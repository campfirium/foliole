import { EditorSelection, type EditorState } from '@codemirror/state';
import { EditorView, layer, RectangleMarker, type LayerMarker } from '@codemirror/view';

import { MARK_PADDING_BLOCK } from './liveMarkdownTheme';
import { strongSpansAt } from './strongCaretSpans';

/** Matches the native caret, which keeps this width at every text size. */
const CARET_WIDTH = 1;
const CARET_CLASS = 'cm-strong-caret';

/** The side of a bold boundary the next typed character belongs to. */
export function resolveStrongCaretTail(state: EditorState): 'left' | 'right' | null {
  const { main, ranges } = state.selection;
  if (state.readOnly || ranges.length !== 1 || !main.empty) return null;
  for (const span of strongSpansAt(state, main.head)) {
    if (main.head === span.contentTo || main.head === span.from) return 'left';
    if (main.head === span.to || main.head === span.contentFrom) return 'right';
  }
  return null;
}

/**
 * Stands in for the native caret at a bold boundary: the same line, plus a short foot toward the side
 * typing belongs to. Drawing both as one element keeps their width, height and blink identical.
 */
class StrongCaretMarker implements LayerMarker {
  constructor(
    private readonly side: 'left' | 'right',
    private readonly left: number,
    private readonly top: number,
    private readonly height: number,
    private readonly fontSize: number
  ) {}

  eq(other: StrongCaretMarker) {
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
    caret.style.setProperty('--strong-caret-text-height', `${this.height}px`);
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
  const side = view.hasFocus && !view.composing ? resolveStrongCaretTail(view.state) : null;
  if (!side) return [];
  const { head } = view.state.selection.main;
  const fontSize = readFontSize(view, head);
  return RectangleMarker.forRange(view, '', EditorSelection.cursor(head))
    .map(({ height, left, top }) => new StrongCaretMarker(side, left, top, height, fontSize));
}

const caretLayer = layer({
  above: true,
  class: 'cm-strong-caret-layer',
  markers: createCaretMarkers,
  // The editor sends an empty update when a composition ends without changing the text.
  update: (update) => update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged ||
    update.transactions.length === 0
});

const CARET_LINE = `${CARET_WIDTH}px solid var(--role-text)`;

const caretTheme = EditorView.theme({
  '.cm-strong-caret-layer': { pointerEvents: 'none' },
  [`.${CARET_CLASS}`]: {
    animation: 'cm-strong-caret-blink 1s steps(1) infinite',
    borderBottom: CARET_LINE,
    boxSizing: 'border-box',
    // Just clears the glyphs without looking taller; tight line spacing shrinks it like the mark padding.
    height: `calc(var(--strong-caret-text-height) + min(0.1em, ${MARK_PADDING_BLOCK}))`,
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
  [`.cm-scroller:has(> .cm-strong-caret-layer > .${CARET_CLASS}) .cm-content`]: { caretColor: 'transparent' },
  '@keyframes cm-strong-caret-blink': { '50%': { opacity: 0 } }
});

export const strongCaretTail = [caretLayer, caretTheme];
