import { Facet, type EditorState } from '@codemirror/state';

import type { EditorSelection } from './EditorAdapter';

export const paragraphMarkerRangeFacet = Facet.define<EditorSelection, EditorSelection | null>({
  combine: (values) => values[0] ?? null
});

/**
 * The line classes put on from outside the preview: the active line and the reading marker.
 *
 * CodeMirror rebuilds a widget that starts a line whenever only that line's classes change, which makes images and
 * formulas flash. A widget that differs by these marks is compared as changed instead, and then keeps its element
 * through `updateDOM`.
 */
export function resolveLineMarks(state: EditorState, lineFrom: number) {
  const line = state.doc.lineAt(lineFrom);
  const active = state.selection.ranges.some((range) => range.head >= line.from && range.head <= line.to);
  const marker = state.facet(paragraphMarkerRangeFacet);
  const marked = marker !== null && marker.from <= line.to && marker.to > line.from;
  return `${active ? 'active' : ''}${marked ? ' marked' : ''}`;
}

export function haveLineMarksChanged(before: EditorState, after: EditorState) {
  if (before.facet(paragraphMarkerRangeFacet) !== after.facet(paragraphMarkerRangeFacet)) return true;
  if (before.selection.eq(after.selection)) return false;
  const activeLines = (state: EditorState) => state.selection.ranges.map((range) => state.doc.lineAt(range.head).from).join();
  return activeLines(before) !== activeLines(after);
}
