import { requestDemoReviewPreview } from '../../../shared/platform/runtime/demoReviewPreviewRequest';
import { getDemoRuntimeState } from '../../../shared/platform/runtime/demoRuntime';
import { isFsrsWorkspaceListNode, type WorkspaceListNode, type WorkspaceListNodesById } from '../model/workspaceListNode';

/** An Item with something to review, and only in the web demo, where its first review may be days away. */
export function canPreviewDemoReview(node: WorkspaceListNode | undefined) {
  return Boolean(getDemoRuntimeState().isDemo && node?.kind === 'item' && isFsrsWorkspaceListNode(node) &&
    (node.hasContent || node.hasReveal));
}

export function createDemoReviewPreviewMenuProps(nodeIds: string[], nodesById: WorkspaceListNodesById, closeContextMenu: () => void) {
  const [nodeId] = nodeIds;
  if (!nodeId || nodeIds.length !== 1 || !canPreviewDemoReview(nodesById[nodeId])) return {};
  return { onPreviewReview: () => {
    requestDemoReviewPreview(nodeId);
    closeContextMenu();
  } };
}
