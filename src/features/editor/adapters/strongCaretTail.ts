import { EditorSelection, type EditorState } from '@codemirror/state';
import { EditorView, layer, RectangleMarker } from '@codemirror/view';

import { strongSpansAt } from './strongCaretSpans';

const CARET_WIDTH = 1;
const TAIL_HEIGHT = 2;
const TAIL_WIDTH = 7;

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

function isCaretAfterText(node: Node, offset: number) {
  if (node instanceof Text) return offset > 0;
  const previous = node.childNodes[offset - 1];
  return previous instanceof Text || (previous instanceof HTMLElement && previous.isContentEditable && previous.textContent !== '');
}

/** The native caret matches the text height right after text, but fills the taller line box elsewhere. */
function readCaretOverhang(view: EditorView, textHeight: number) {
  const selection = view.contentDOM.ownerDocument.getSelection();
  const node = selection?.focusNode;
  if (!selection || !node || isCaretAfterText(node, selection.focusOffset)) return 0;
  const element = node instanceof Element ? node : node.parentElement;
  const lineHeight = element ? Number.parseFloat(getComputedStyle(element).lineHeight) : Number.NaN;
  return Number.isFinite(lineHeight) ? Math.max(0, (lineHeight - textHeight) / 2) : 0;
}

function createTailMarkers(view: EditorView) {
  const side = view.hasFocus ? resolveStrongCaretTail(view.state) : null;
  if (!side) return [];
  const caret = EditorSelection.cursor(view.state.selection.main.head);
  return RectangleMarker.forRange(view, '', caret).map(({ height, left, top }) => new RectangleMarker(
    'cm-strong-caret-tail',
    side === 'left' ? left - TAIL_WIDTH + CARET_WIDTH : left,
    top + height + readCaretOverhang(view, height) - TAIL_HEIGHT,
    TAIL_WIDTH,
    TAIL_HEIGHT
  ));
}

const tailLayer = layer({
  above: true,
  class: 'cm-strong-caret-layer',
  markers: createTailMarkers,
  update: (update) => update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged
});

const tailTheme = EditorView.theme({
  '.cm-strong-caret-layer': { pointerEvents: 'none' },
  '.cm-strong-caret-tail': { backgroundColor: 'var(--role-text)' }
});

export const strongCaretTail = [tailLayer, tailTheme];
