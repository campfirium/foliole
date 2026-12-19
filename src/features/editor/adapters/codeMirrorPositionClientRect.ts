import type { EditorView } from '@codemirror/view';

type PositionRect = Pick<DOMRect, 'bottom' | 'left' | 'right' | 'top'>;

function hasPlace(rect: PositionRect | null): rect is PositionRect {
  return rect !== null && (rect.left !== 0 || rect.top !== 0 || rect.right !== 0 || rect.bottom !== 0);
}

function readLineBlockCoords(view: EditorView, position: number): PositionRect | null {
  try {
    const block = view.lineBlockAt(position);
    const left = view.contentDOM.getBoundingClientRect().left;
    const top = view.documentTop + block.top;
    return { bottom: top + block.height, left, right: left, top };
  } catch {
    return null;
  }
}

/**
 * Screen coordinates of a position. At the start of a line that holds only an image or a formula, CodeMirror answers
 * with an all-zero rectangle; taking that as the top of the window scrolls the reader backwards.
 */
export function readPositionCoords(view: EditorView, position: number): PositionRect | null {
  const after = view.coordsAtPos(position);
  if (after === null || hasPlace(after)) return after;
  const before = view.coordsAtPos(position, -1);
  return hasPlace(before) ? before : readLineBlockCoords(view, position);
}

export function resolvePositionClientRect(view: EditorView, position: number) {
  const rect = readPositionCoords(view, position);
  return rect ? new DOMRect(rect.left, rect.top, rect.right - rect.left, rect.bottom - rect.top) : null;
}
