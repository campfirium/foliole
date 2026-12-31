import type { WorkspaceHistoryExecution } from './workspaceHistoryApplyResult';
import { getWorkspaceMutationRepository } from './workspaceMutationRepository';
import { createWorkspaceNodeMutationPatch } from './workspaceNodeMutationPatch';
import { buildRenamedWorkspaceNode, loadWorkspaceTitleDocument } from './workspaceNodeTitleMutation';
import type { WorkspaceState } from './workspaceStore';
import type { WorkspaceStructureRenameEntry } from './workspaceStructureHistoryTypes';

export async function applyWorkspaceStructureRenameHistory(
  get: () => WorkspaceState,
  entry: WorkspaceStructureRenameEntry,
  mode: 'redo' | 'undo', execution?: WorkspaceHistoryExecution
) {
  const sourceTitle = mode === 'undo' ? entry.afterTitle : entry.beforeTitle;
  const targetTitle = mode === 'undo' ? entry.beforeTitle : entry.afterTitle;
  const isSource = (node: WorkspaceState['nodesById'][string] | undefined) =>
    node?.title === sourceTitle && node.kind === entry.kind;
  if (!isSource(get().nodesById[entry.nodeId])) return null;
  // List state drops unopened bodies; writing from it without the saved document would erase them.
  const document = await loadWorkspaceTitleDocument((read) => { read(get()); }, entry.nodeId);
  const current = get().nodesById[entry.nodeId];
  if (document === null || !current || !isSource(current)) return null;
  const requested = buildRenamedWorkspaceNode(current, targetTitle, document);
  if (!requested) return null;
  if (execution && !execution.beforeSubmit()) return null;
  const result = await getWorkspaceMutationRepository().syncNodeMutation(requested);
  if (result?.updatedNodeIds?.includes(entry.nodeId)) execution?.committed(entry);
  const latest = get();
  if (!result?.updatedNodeIds?.includes(entry.nodeId) || latest.nodesById[entry.nodeId]?.title !== sourceTitle) {
    return null;
  }
  const targetResult = { ...result };
  delete targetResult.activeNodeId;
  delete targetResult.nodeOrder;
  const patch = createWorkspaceNodeMutationPatch(latest, targetResult);
  if (!patch.nodesById) return null;
  const acceptedNode = patch.nodesById[entry.nodeId];
  if (!acceptedNode) return null;
  return {
    nodesById: {
      ...patch.nodesById,
      [entry.nodeId]: {
        ...acceptedNode,
        content: requested.content,
        hasContent: requested.content.trim().length > 0
      }
    }
  };
}
