import { requestHighlightImport } from '../../features/highlightImport/highlightImportRequest';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useWorkspaceStore } from '../../store/workspaceStore';

type NodesById = Record<string, Pick<Node, 'anchorLink' | 'kind' | 'parentNodeId'> | undefined>;

/** A chapter is left out here; PDFs and books with chapters are refused once the topic is looked up. */
export function canImportHighlightsIntoNode(nodesById: NodesById, nodeId: string | null) {
  const node = nodeId ? nodesById[nodeId] : undefined;
  if (node?.kind !== 'topic' || node.anchorLink) return false;
  return !node.parentNodeId || nodesById[node.parentNodeId]?.kind !== 'topic';
}

export function requestHighlightImportForActiveTopic() {
  const { activeNodeId, nodesById } = useWorkspaceStore.getState();
  if (!activeNodeId || !canImportHighlightsIntoNode(nodesById, activeNodeId)) return false;
  requestHighlightImport(activeNodeId);
  return true;
}
