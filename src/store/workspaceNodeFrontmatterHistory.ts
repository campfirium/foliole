import { appliedWorkspaceHistory, type WorkspaceHistoryApplyResult, type WorkspaceHistoryExecution } from './workspaceHistoryApplyResult';
import type { WorkspaceState } from './workspaceStore';

export interface NodeFrontmatterSnapshot {
  content: string;
  frontmatter: string | null;
}

/** A property edit, or leading YAML leaving the body for the properties: body and field change together. */
export interface WorkspaceNodeFrontmatterHistoryEntry {
  type: 'node.frontmatter';
  id: string;
  title: 'Edit Properties';
  nodeId: string;
  before: NodeFrontmatterSnapshot;
  after: NodeFrontmatterSnapshot;
}

/** Leading blocks the user put back by undoing a move; leaving the document must not move them again. */
const rejectedMoves = new Set<string>();

export function isRejectedNodeFrontmatterMove(nodeId: string, content: string) {
  return rejectedMoves.has(`${nodeId}\u0000${content}`);
}

export async function applyWorkspaceNodeFrontmatterHistory(args: {
  entry: WorkspaceNodeFrontmatterHistoryEntry;
  execution?: WorkspaceHistoryExecution;
  get: () => WorkspaceState;
  mode: 'redo' | 'undo';
}): Promise<WorkspaceHistoryApplyResult> {
  const { entry, mode } = args;
  const expected = mode === 'undo' ? entry.after : entry.before;
  const next = mode === 'undo' ? entry.before : entry.after;
  const state = args.get();
  const node = state.nodesById[entry.nodeId];
  if (!node || state.trashedNodeIds.includes(entry.nodeId) || node.content !== expected.content
    || (node.frontmatter ?? null) !== expected.frontmatter) return { status: 'invalid' };
  if (args.execution && !args.execution.beforeSubmit()) return { status: 'failed' };
  const saved = await state.updateNodeContent(entry.nodeId, next.content,
    { baseContent: expected.content, frontmatter: next.frontmatter });
  if (!saved) return { status: 'failed' };
  if (entry.before.content !== entry.after.content) {
    const key = `${entry.nodeId}\u0000${entry.before.content}`;
    if (mode === 'undo') rejectedMoves.add(key);
    else rejectedMoves.delete(key);
  }
  args.execution?.committed(entry);
  return appliedWorkspaceHistory(entry, {});
}
