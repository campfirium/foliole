import type { EditorTextAnchorDecoration } from '../adapters/EditorAdapter';

import type { MarkdownTablePlan } from './markdownTablePlans';

export type MarkdownTablePreviewHighlightAction =
  | { from: number; kind: 'create'; to: number }
  | { kind: 'remove'; nodeId: string };

/** The preview holds a snapshot; it may only create highlights while every cell still sits where it did. */
export function isMarkdownTableInContent(table: MarkdownTablePlan, content: string) {
  return table.rows.every((row) => row.cells.every((cell) => content.slice(cell.from, cell.to) === cell.text));
}

/** The innermost saved highlight covering the range; one still being written has no real node to remove yet. */
export function findRemovableHighlight(decorations: readonly EditorTextAnchorDecoration[], from: number, to: number) {
  return decorations
    .filter((entry) => entry.kind === 'highlight' && entry.from <= from && entry.to >= to &&
      entry.nodeId && !entry.nodeId.startsWith('pending-'))
    .sort((a, b) => (a.to - a.from) - (b.to - b.from))[0]?.nodeId ?? null;
}

export function resolveSelectionHighlightAction(
  decorations: readonly EditorTextAnchorDecoration[],
  content: string,
  range: { from: number; to: number }
): MarkdownTablePreviewHighlightAction | null {
  if (!content.slice(range.from, range.to).trim()) return null;
  const nodeId = findRemovableHighlight(decorations, range.from, range.to);
  return nodeId ? { kind: 'remove', nodeId } : { from: range.from, kind: 'create', to: range.to };
}
