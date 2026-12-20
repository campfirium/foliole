import { EditorSelection, type EditorState } from '@codemirror/state';
import { EditorView, layer, RectangleMarker, type LayerMarker } from '@codemirror/view';

import { MARK_PADDING_BLOCK } from './liveMarkdownTheme';
import { pendingMarkEndAt } from './markCaretPending';
import { hiddenMarkerRunsAt, isComposingMarkedText } from './markCaretSpans';

/** Matches the native caret, which keeps this width at every text size. */
const CARET_WIDTH = 1;
const CARET_CLASS = 'cm-mark-caret';

/** The side of a style boundary the next typed character belongs to. */
export function resolveMarkCaretTail(state: EditorState): 'left' | 'right' | null {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1 || !main.empty) return null;
  if (pendingMarkEndAt(state, main.head)) return 'left';
  for (const { closing, from, to } of hiddenMarkerRunsAt(state, main.head)) {
    if (main.head < from || main.head > to) continue;
    // Between stacked markers the caret is still inside the outer style.
    return (closing ? main.head < to : main.head === from) ? 'left' : 'right';
  }
  return null;
}

/**
 * Stands in for the native caret at a style boundary: the same line, plus a short foot toward the side
 * typing belongs to. Drawing both as one element keeps their width, height and blink identical.
 */
class MarkCaretMarker implements LayerMarker {
  constructor(
    private readonly side: 'left' | 'right',
    private readonly left: number,
    private readonly top: number,
    private readonly height: number,
    private readonly fontSize: number
  ) {}

  eq(other: MarkCaretMarker) {
    return other.side === this.side && other.left === this.left && other.top === this.top &&
      other.height === this.height && other.fontSize === this.fontSize;
  }

  // A moved caret is always a new element, so it starts its blink visible like the native one.
  draw() {
    const caret = document.createElement('div');
    caret.className = `${CARET_CLASS} ${CARET_CLASS}-${this.side}`;
    caret.style.fontSize = `${this.fontSize}px`;
    caret.style.left = `${this.left}px`;
    caret.style.top = `${this.top}px`;
    caret.style.setProperty('--mark-caret-text-height', `${this.height}px`);
    return caret;
  }
}

function readFontSize(view: EditorView, position: number) {
  const { node } = view.domAtPos(position);
  const element = node instanceof Element ? node : node.parentElement;
  return Number.parseFloat(getComputedStyle(element ?? view.contentDOM).fontSize) || view.defaultLineHeight / 1.75;
}

function createCaretMarkers(view: EditorView) {
  // An input method draws its own marked text, so the native caret stays in charge while composing.
  const side = view.hasFocus && !isComposingMarkedText(view) ? resolveMarkCaretTail(view.state) : null;
  if (!side) return [];
  const { head } = view.state.selection.main;
  const fontSize = readFontSize(view, head);
  return RectangleMarker.forRange(view, '', EditorSelection.cursor(head))
    .map(({ height, left, top }) => new MarkCaretMarker(side, left, top, height, fontSize));
}

const caretLayer = layer({
  above: true,
  class: 'cm-mark-caret-layer',
  markers: createCaretMarkers,
  // The editor sends an empty update when a composition ends without changing the text.
  update: (update) => update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged ||
    update.transactions.length === 0
});

const CARET_LINE = `${CARET_WIDTH}px solid var(--role-text)`;

const caretTheme = EditorView.theme({
  '.cm-mark-caret-layer': { pointerEvents: 'none' },
  [`.${CARET_CLASS}`]: {
    animation: 'cm-mark-caret-blink 1s steps(1) infinite',
    borderBottom: CARET_LINE,
    boxSizing: 'border-box',
    // Just clears the glyphs without looking taller; tight line spacing shrinks it like the mark padding.
    height: `calc(var(--mark-caret-text-height) + min(0.1em, ${MARK_PADDING_BLOCK}))`,
    position: 'absolute',
    width: '0.25em'
  },
  [`.${CARET_CLASS}-left`]: {
    borderBottomRightRadius: '0.08em',
    borderRight: CARET_LINE,
    transform: `translateX(calc(${CARET_WIDTH}px - 100%))`
  },
  [`.${CARET_CLASS}-right`]: { borderBottomLeftRadius: '0.08em', borderLeft: CARET_LINE },
  // Tied to the drawn caret, so there is never a moment with two carets or none.
  [`.cm-scroller:has(> .cm-mark-caret-layer > .${CARET_CLASS}) .cm-content`]: { caretColor: 'transparent' },
  '@keyframes cm-mark-caret-blink': { '50%': { opacity: 0 } }
});

export const markCaretTail = [caretLayer, caretTheme];
