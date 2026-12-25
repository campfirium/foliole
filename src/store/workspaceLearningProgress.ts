import type { WorkspaceNodeSnapshot } from '../../lib/core/database/workspaceSnapshotHelpers';
import { nodeReadingSummary, nodeReviewSummary } from '../../lib/core/nodes/nodeLearningSummary';
import { isFsrsReviewItemNode, isReadingReviewItemNode } from '../features/review/model/reviewItemKind';

/** Whether Relearn would clear anything: a topic or item with reading progress, review progress or a shelf mark. */
export function hasLearningProgress(node: WorkspaceNodeSnapshot) {
  if (node.id.startsWith('special-')) return false;
  if (!isFsrsReviewItemNode(node) && !isReadingReviewItemNode(node)) return false;
  return Boolean(nodeReviewSummary(node) || nodeReadingSummary(node) || node.shelvedAt);
}
