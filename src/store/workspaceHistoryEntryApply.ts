import { restoreFlowHistoryEntry } from '../../lib/core/flow/flowHistoryEntry';

import type { WorkspaceActionHistoryEntry } from './workspaceActionHistoryEntry';
import { applyWorkspaceDeleteHistory } from './workspaceDeleteHistoryApply';
import type { WorkspaceHistoryApplyResult, WorkspaceHistoryExecution } from './workspaceHistoryApplyResult';
import { createWorkspaceHistoryMutationTimestamp } from './workspaceHistoryTimestamp';
import { applyWorkspaceNodeFrontmatterHistory } from './workspaceNodeFrontmatterHistory';
import { applyWorkspaceReadingHistory } from './workspaceReadingHistoryApply';
import { applyWorkspaceRestoreHistory } from './workspaceRestoreHistory';
import { applyWorkspaceReviewGradeHistory } from './workspaceReviewGradeHistoryApply';
import { applyWorkspaceShelveHistory } from './workspaceShelveHistoryApply';
import type { WorkspaceState } from './workspaceStore';
import { applyWorkspaceStructureHistoryEntry } from './workspaceStructureHistoryEntryApply';

export function applyWorkspaceHistoryEntry(args: {
  execution?: WorkspaceHistoryExecution;
  entry: WorkspaceActionHistoryEntry;
  get: () => WorkspaceState;
  mode: 'redo' | 'undo';
}): Promise<WorkspaceHistoryApplyResult> {
  try { args = { ...args, entry: restoreFlowHistoryEntry(args.entry, args.get().reviewSession) }; }
  catch { return Promise.resolve({ status: 'invalid' }); }
  const mutationTimestamp = createWorkspaceHistoryMutationTimestamp(
    'mutationTimestamp' in args.entry ? args.entry.mutationTimestamp : null
  );
  if (args.entry.type === 'node.frontmatter') return applyWorkspaceNodeFrontmatterHistory({ ...args, entry: args.entry });
  if (args.entry.type === 'topic.dismiss') {
    return applyWorkspaceReadingHistory({ ...args, entry: args.entry, mutationTimestamp });
  }
  if (args.entry.type === 'topic.shelve') {
    return applyWorkspaceShelveHistory({ ...args, entry: args.entry, mutationTimestamp });
  }
  if (args.entry.type === 'review.grade') {
    return applyWorkspaceReviewGradeHistory({ ...args, entry: args.entry, mutationTimestamp });
  }
  if (args.entry.type === 'workspace.restore') return applyWorkspaceRestoreHistory({ ...args, entry: args.entry, mutationTimestamp });
  if (args.entry.type === 'workspace.delete') {
    return applyWorkspaceDeleteHistory({ ...args, entry: args.entry, mutationTimestamp });
  }
  return applyWorkspaceStructureHistoryEntry({ ...args, entry: args.entry });
}
