import { loadCompanionWorkspaceNodeFromDb } from '../../../../../lib/core/database/companionWorkspaceNodeRead';
import { isFsrsReviewItemNode } from '../../../../../lib/core/review/reviewItemKind';
import { hasLearningProgress } from '../../../../store/workspaceLearningProgress';
import type { WorkspaceRelatedReading } from '../../../../store/workspaceNodeMetadataHistory';
import { buildWorkspaceMetadataMutation } from '../../../../store/workspaceNodeMetadataMutation';
import { maintainWorkspaceSnapshotSequentialReading } from '../../../../store/workspaceSnapshotSequentialReading';

import { runCompanionHistoryMutation } from './companionFlowHistory';
import { commitCompanionNodeHistoryWithDb, createCompanionMetadataVersions } from './companionNodeHistory';
import { recordCompanionReviewResets } from './companionReviewResetHistory';
import type { CompanionBatchTarget } from './companionWorkspaceBatchTrash';
import { deriveCompanionBoundedWriteOrder } from './companionWriteNodeOrder';
import { loadCompanionWriteNodes } from './companionWriteNodes';
import { iosCompanionHostName } from './iosCompanionMutationState';

export const companionRelearnHistoryTitle = 'Relearn';

/** Takes the selected topics off the shelf as one undoable action, keeping Sequential Reading in step as a single unshelve does. */
export function unshelveCompanionBatch(targets: readonly CompanionBatchTarget[]) {
  let readingNodeIds: string[] = [];
  return runCompanionHistoryMutation(async db => {
    const host = await iosCompanionHostName(db);
    const ids = targets.map(target => target.id);
    const before = await loadCompanionWriteNodes(db, [], { host, attachments: false, sequentialReading: true, keptIds: ids });
    // The read is null only when a selected node is gone.
    if (!before) throw new Error('workspace_batch_selection_changed');
    if (targets.some(({ id, version }) => before[id]?.currentVersionId !== version)) throw new Error('workspace_batch_selection_changed');
    const now = new Date().toISOString();
    let after = before;
    const changed: string[] = [];
    for (const id of ids) {
      if (!after[id]?.shelvedAt) continue;
      const mutation = buildWorkspaceMetadataMutation({ type: 'unshelve', nodeId: id }, after, now);
      after = { ...after, ...Object.fromEntries(mutation.nodes.map(node => [node.id, node])) };
      changed.push(id);
    }
    if (!changed.length) return [];
    const readings = maintainWorkspaceSnapshotSequentialReading({ before, after, changedNodeIds: changed,
      nodeOrder: await deriveCompanionBoundedWriteOrder(db, before, after, changed), now });
    const records = await createCompanionMetadataVersions(db, changed.map(id => after[id]!), host);
    await commitCompanionNodeHistoryWithDb(db, records, 'unshelve', 'local_mutation', null, readings, undefined, host);
    readingNodeIds = readings.map(change => change.nodeId);
    return changed;
  }, nodeIds => ({ kind: 'nodes', nodeIds, structure: true, metadata: true, ...(readingNodeIds.length ? { readingNodeIds } : {}) }));
}

/**
 * Relearns the selected topics and items as one undoable action, as the desktop Relearn does: reading progress
 * and item review progress are cleared and any shelf mark lifted. Material made from them is left alone, and
 * content in Trash stays there.
 */
export function relearnCompanionBatch(targets: readonly CompanionBatchTarget[]) {
  let readingNodeIds: string[] = [];
  let reviewNodeIds: string[] = [];
  return runCompanionHistoryMutation(async db => {
    const host = await iosCompanionHostName(db);
    const nodes = await Promise.all(targets.map(target => loadCompanionWorkspaceNodeFromDb(db, target.id, host)));
    if (targets.some((target, index) => nodes[index]?.currentVersionId !== target.version)) throw new Error('workspace_batch_selection_changed');
    const now = new Date().toISOString();
    const readings: WorkspaceRelatedReading[] = [];
    const itemIds: string[] = [];
    const changed = nodes.flatMap(node => {
      if (!node || !hasLearningProgress(node)) return [];
      if (node.reading) readings.push({ nodeId: node.id, beforeReading: node.reading, afterReading: null });
      if (isFsrsReviewItemNode(node)) itemIds.push(node.id);
      return [{ ...node, shelvedAt: null, updatedAt: now }];
    });
    if (!changed.length) return [];
    const records = await createCompanionMetadataVersions(db, changed, host);
    const resets = await recordCompanionReviewResets(db, itemIds, host, now);
    await commitCompanionNodeHistoryWithDb(db, records, companionRelearnHistoryTitle, 'local_mutation', null, readings, undefined, host, resets);
    readingNodeIds = readings.map(change => change.nodeId);
    reviewNodeIds = itemIds;
    return changed.map(node => node.id);
  }, nodeIds => ({ kind: 'nodes', nodeIds, metadata: true, ...(readingNodeIds.length ? { readingNodeIds } : {}),
    ...(reviewNodeIds.length ? { reviewNodeIds } : {}) }));
}
