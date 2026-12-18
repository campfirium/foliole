import { createWorkspaceActionHistoryEntryId } from './workspaceActionHistoryEntry';
import { pushWorkspaceUndoEntry } from './workspaceActionHistoryState';
import type { NodeFrontmatterSnapshot } from './workspaceNodeFrontmatterHistory';
import { useWorkspaceStore } from './workspaceStore';

/** Writes the node's YAML field (and body, when YAML moves out of it) as one undoable change. */
export async function commitNodeFrontmatter(nodeId: string, next: { content?: string; frontmatter: string | null }) {
  const state = useWorkspaceStore.getState();
  const node = state.nodesById[nodeId];
  if (!node || state.trashedNodeIds.includes(nodeId)) return false;
  const before: NodeFrontmatterSnapshot = { content: node.content, frontmatter: node.frontmatter ?? null };
  const after: NodeFrontmatterSnapshot = { content: next.content ?? node.content, frontmatter: next.frontmatter };
  if (before.content === after.content && before.frontmatter === after.frontmatter) return false;
  const saved = state.updateNodeContent(nodeId, after.content, { baseContent: before.content, frontmatter: after.frontmatter });
  if (useWorkspaceStore.getState().nodesById[nodeId] === node) return saved;
  useWorkspaceStore.setState((current) => ({
    appActionHistory: pushWorkspaceUndoEntry(current.appActionHistory, {
      type: 'node.frontmatter', id: createWorkspaceActionHistoryEntryId(), title: 'Edit Properties', nodeId, before, after
    })
  }));
  return saved;
}
