// The same actions as the phone performs them. The batch Trash, restore and move shells need the app's database
// owner, so these repeat their inner production steps on the peer's own connection.
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import { saveCompanionContentEditWithDb } from '../../src/shared/platform/companion/editing/companionContentEditing.js';
import { clearCompanionHistoryLearning } from '../../src/shared/platform/companion/runtime/companionHistoryLearning.js';
import { commitCompanionNodeHistoryWithDb, createCompanionMetadataVersions } from '../../src/shared/platform/companion/runtime/companionNodeHistory.js';
import { loadCompanionBatchTrashNodes } from '../../src/shared/platform/companion/runtime/companionTrashSequentialReading.js';
import { prepareCompanionBatchPurge, purgeCompanionTrashBatch } from '../../src/shared/platform/companion/runtime/companionWorkspaceBatchPurge.js';
import { mutateCompanionWorkspace } from '../../src/shared/platform/companion/runtime/companionWorkspaceMutations.js';
import { saveIosReadingWithDb, saveIosReviewWithDb } from '../../src/shared/platform/companion/runtime/iosCompanionActiveDatabaseWrites.js';
import { iosCompanionHostName } from '../../src/shared/platform/companion/runtime/iosCompanionMutationState.js';
import { loadIosCompanionWorkspaceSnapshot } from '../../src/shared/platform/companion/sync/workspace-state/iosCompanionWorkspaceSnapshotStore.js';
import { toReadingPayload } from '../../src/shared/platform/companionSyncStateWriters.js';

import type { SimActions } from './syncSimulatorActions.testSupport.js';
import { usePhone } from './syncSimulatorMembers.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

type NodePatch = { deletedAt?: string | null; parentNodeId?: string | null; updatedAt: string };

async function commitNodes(db: DbPort, nodeIds: string[], patch: NodePatch, title: string) {
  const host = await iosCompanionHostName(db);
  const { nodes } = await loadCompanionBatchTrashNodes(db, nodeIds, host);
  const records = await createCompanionMetadataVersions(db, nodeIds.map(id => ({ ...nodes[id]!, ...patch })), host);
  await commitCompanionNodeHistoryWithDb(db, records, title,
    title === 'Restore from Trash' ? 'local_restore' : 'local_mutation', null, [], undefined, host);
}

export function phoneActions(device: SimDevice): SimActions {
  const run = <T>(write: (db: DbPort) => Promise<T>) => device.peer.db.transaction(write);
  const edit = async (nodeId: string, content: string, at: string) => {
    const base = await loadCurrentSyncNodeRecord(device.peer.db, nodeId, false);
    await run(db => saveCompanionContentEditWithDb(db, { nodeId, baseVersionId: base!.version_id!,
      versionId: `sim-phone-${nodeId}-${at}`, content, updatedAt: at }, false));
  };
  return {
    // The phone creates an empty node and then saves what is typed into it.
    create: async input => {
      usePhone(device);
      await mutateCompanionWorkspace({ type: 'create', kind: input.kind as 'topic', title: input.title,
        parentNodeId: input.parentNodeId, nodeId: input.nodeId });
      if (input.content) await edit(input.nodeId, input.content, input.at);
    },
    purge: async nodeIds => {
      usePhone(device);
      const snapshot = await loadIosCompanionWorkspaceSnapshot(device.peer.db);
      const roots = nodeIds.map(id => ({ id, version: snapshot!.nodesById[id]!.currentVersionId! }));
      const plan = prepareCompanionBatchPurge(snapshot!.nodesById, roots);
      if (!plan) throw new Error('sim_phone_purge_unavailable');
      await purgeCompanionTrashBatch(plan);
    },
    edit: (node, content, at) => edit(node.id, content, at),
    trash: (nodeIds, at) => run(db => commitNodes(db, nodeIds, { deletedAt: at, updatedAt: at }, 'Move to Trash')),
    restore: (nodeIds, at) => run(db => commitNodes(db, nodeIds, { deletedAt: null, updatedAt: at }, 'Restore from Trash')),
    move: (node, parentNodeId, at) => run(db => commitNodes(db, [node.id], { parentNodeId, updatedAt: at }, 'Move')),
    saveReading: (nodeId, reading, _at, historyOrder, completedReviewDay) => run(async db => {
      if (!reading) return clearCompanionHistoryLearning(db, 'node_reading', nodeId);
      await saveIosReadingWithDb(db, { node_id: nodeId, reading_json: JSON.stringify(toReadingPayload(reading as never)),
        ...(historyOrder ? { historyOrder: true } : {}), ...(completedReviewDay ? { completedReviewDay } : {}) });
    }),
    review: (nodeId, opId, grade, at) => run(async db => {
      await saveIosReviewWithDb(db, { node_id: nodeId, review_json: '{}',
        review_log_json: JSON.stringify({ opId, grade, schedulerVersion: 'fsrs-6', reviewedAt: at }) });
    })
  };
}
