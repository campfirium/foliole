import type { MutableRefObject } from 'react';

import type { EditorAdapter, EditorSelection } from '../../features/editor/adapters/EditorAdapter';
import { isTextAnchorLocator, type Node } from '../../features/nodes/model/nodeTypes';
import { resolveTextAnchorLocatorInContent } from '../../features/nodes/model/textAnchorResolution';
import type { LocatorHighlightMatch } from '../../shared/textAnchorTarget';
import type { SelectionCommandPayload } from '../contextCommands';

export type NormalizedSelection = {
  from: number;
  to: number;
};

function normalizeSelection(selection: EditorSelection): NormalizedSelection {
  return {
    from: Math.min(selection.from, selection.to),
    to: Math.max(selection.from, selection.to)
  };
}

export function resolveSelection(editorRef: MutableRefObject<EditorAdapter | null>) {
  return editorRef.current?.getSelectionRanges().map(normalizeSelection).find((range) => range.from < range.to) ?? null;
}

export function findPayloadEntryLocator(payload: SelectionCommandPayload) {
  if (payload.entries.length !== 1) {
    return null;
  }
  return payload.entries[0]?.locator ?? null;
}

export function findExactLocatorHighlight(
  activeNodeId: string,
  nodesById: Record<string, Node>,
  locator: { from: number; originalText: string; to: number },
  trashedNodeIds: string[]
): LocatorHighlightMatch | null {
  const trashedNodeIdSet = new Set(trashedNodeIds);
  for (const nodeId in nodesById) {
    if (!Object.hasOwn(nodesById, nodeId)) continue;
    const node = nodesById[nodeId]!;
    if (
      node.parentNodeId !== activeNodeId ||
      trashedNodeIdSet.has(node.id) ||
      node.anchorLink?.kind !== 'highlight' ||
      !isTextAnchorLocator(node.anchorLink.locator)
    ) {
      continue;
    }
    // Selections are in editor offsets; a stored range on a CRLF parent is not.
    const storedLocator = node.anchorLink.locator;
    const parentContent = nodesById[activeNodeId]?.content;
    const nodeLocator = (parentContent?.includes('\r')
      ? resolveTextAnchorLocatorInContent(parentContent, storedLocator) : null) ?? storedLocator;
    if (
      nodeLocator.from === locator.from &&
      nodeLocator.to === locator.to &&
      nodeLocator.originalText === locator.originalText
    ) {
      return {
        kind: 'highlight',
        canAdjustRange: true,
        locator: nodeLocator,
        nodeId: node.id,
        originalText: nodeLocator.originalText
      };
    }
  }
  return null;
}

export { findTextAnchorAtPosition, type LocatorHighlightMatch } from '../../shared/textAnchorTarget';
