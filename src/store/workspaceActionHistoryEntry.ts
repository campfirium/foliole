import type { WorkspaceDeleteHistoryEntry } from './workspaceDeleteHistoryEntry';
import type { WorkspaceNodeFrontmatterHistoryEntry } from './workspaceNodeFrontmatterHistory';
import type { WorkspaceRestoreHistoryEntry } from './workspaceRestoreHistory';
import type { WorkspaceReviewGradeHistoryEntry } from './workspaceReviewGradeActionHistory';
import type { WorkspaceTopicShelveHistoryEntry } from './workspaceShelveActionHistory';
import type { WorkspaceStructureHistoryEntry } from './workspaceStructureHistoryTypes';
import type { WorkspaceTopicDismissHistoryEntry } from './workspaceTopicDismissActionHistory';

export type WorkspaceActionHistoryEntry =
  | WorkspaceNodeFrontmatterHistoryEntry
  | WorkspaceRestoreHistoryEntry
  | WorkspaceDeleteHistoryEntry
  | WorkspaceReviewGradeHistoryEntry
  | WorkspaceStructureHistoryEntry
  | WorkspaceTopicDismissHistoryEntry
  | WorkspaceTopicShelveHistoryEntry;

export function createWorkspaceActionHistoryEntryId() {
  return `workspace-history-${crypto.randomUUID()}`;
}
