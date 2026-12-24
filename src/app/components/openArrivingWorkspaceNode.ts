import { openWorkspaceNodeWithPreparedDocument } from '../../store/workspaceNodePreparation';
import {
  refreshWorkspaceState,
  refreshWorkspaceStateWithScope,
  type WorkspaceRefreshSource
} from '../../store/workspaceRefreshScheduler';
import { useWorkspaceStore } from '../../store/workspaceStore';

/** Reads one Node and the list it joined rather than the whole library. */
export function refreshArrivingNode(nodeId: string, source: WorkspaceRefreshSource) {
  const libraryScope = useWorkspaceStore.getState().libraryScope;
  if (!libraryScope) return refreshWorkspaceState(source);
  return refreshWorkspaceStateWithScope({ kind: 'nodes', nodeIds: [nodeId], structure: true }, libraryScope, source);
}

/** Selects the Node, and opens it directly when the selection did not take. */
export async function openArrivingNode(
  nodeId: string,
  onSelectNode: (nodeId: string) => Promise<void> | void,
  isCurrent: () => boolean
) {
  await onSelectNode(nodeId);
  if (!isCurrent() || useWorkspaceStore.getState().activeNodeId === nodeId) return;
  const prepared = await openWorkspaceNodeWithPreparedDocument(nodeId, { forceLoad: true, keepWarm: true });
  if (!prepared && isCurrent() && useWorkspaceStore.getState().activeNodeId !== nodeId) {
    useWorkspaceStore.getState().openNode(nodeId);
  }
}
