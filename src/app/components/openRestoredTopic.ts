import { resolveWorkspaceBrowseRootForTarget } from '../../store/workspaceBrowseRoot';
import { useWorkspaceStore } from '../../store/workspaceStore';

/**
 * The restored topic reaches the renderer with the next workspace refresh. Once it is there, leave the
 * Removed view for the topic's folder and open it.
 */
export function openRestoredTopic(nodeId: string, open: (nodeId: string) => void) {
  const openInFolder = () => {
    const state = useWorkspaceStore.getState();
    state.setBrowseRootNode(resolveWorkspaceBrowseRootForTarget({
      browseRootNodeId: state.browseRootNodeId,
      intent: 'target-context',
      nodesById: state.nodesById,
      targetNodeId: nodeId,
      trashedNodeIds: state.trashedNodeIds
    }));
    open(nodeId);
  };
  if (useWorkspaceStore.getState().nodesById[nodeId]) {
    openInFolder();
    return;
  }
  const unsubscribe = useWorkspaceStore.subscribe((state) => {
    if (!state.nodesById[nodeId]) return;
    unsubscribe();
    openInFolder();
  });
}
