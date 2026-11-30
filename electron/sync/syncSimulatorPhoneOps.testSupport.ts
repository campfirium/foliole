// The same actions as the phone performs them. The batch Trash, restore and move shells need the app's database
// owner, so these repeat their inner production steps on the peer's own connection.
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import { loadCurrentSyncNodeRecord } from '../../lib/core/sync/syncNodeGraph.js';
import { saveCompanionContentEditWithDb } from '../../src/shared/platform/companion/editing/companionContentEditing.js';
import { clearCompanionHistoryLearning } from '../../src/shared/platform/companion/runtime/companionHistoryLearning.js';
import { commitCompanionNodeHistoryWithDb, createCompanionMetadataVersions } from '../../src/shared/platform/companion/runtime/companionNodeHistory.js';
import { loadCompanionBatchTrashNodes } from '../../src/shared/platform/companion/runtime/companionTrashSequentialReading.js';
import { saveIosReadingWithDb, saveIosReviewWithDb } from '../../src/shared/platform/companion/runtime/iosCompanionActiveDatabaseWrites.js';
import { iosCompanionHostName } from '../../src/shared/platform/companion/runtime/iosCompanionMutationState.js';
import { toReadingPayload } from '../../src/shared/platform/companionSyncStateWriters.js';

import type { SimActions } from './syncSimulatorActions.testSupport.js';
import type { SimDevice } from './syncSimulatorWorld.testSupport.js';

type NodePatch = { deletedAt?: string | null; parentNodeId?: string | null; updatedAt: string };

async function commitNodes(db: DbPort, nodeIds: string[], patch: NodePatch, title: string) {
  const host = await iosCompanionHostName(db);
  const { nodes } = await loadCompanionBatchTrashNodes(db, nodeIds, host);
  const records = await createCompanionMetadataVersions(db, nodeIds.map(id => ({ ...nodes[id]!, ...patch })), host);
  await commitCompanionNodeHistoryWithDb(db, records, title,
    title === 'Restore from Trash' ? 'local_restore' : 'local_mutation', null, [], undefined, host);
}

const unsupported = () => { throw new Error('sim_phone_action_unsupported'); };

export function phoneActions(device: SimDevice): SimActions {
  const run = <T>(write: (db: DbPort) => Promise<T>) => device.peer.db.transaction(write);
  return {
    create: unsupported,
    purge: unsupported,
    edit: async (node, content, at) => {
      const base = await loadCurrentSyncNodeRecord(device.peer.db, node.id, false);
      await run(db => saveCompanionContentEditWithDb(db, { nodeId: node.id, baseVersionId: base!.version_id!,
        versionId: `sim-phone-${node.id}-${at}`, content, updatedAt: at }, false));
    },
    trash: (nodeIds, at) => run(db => commitNodes(db, nodeIds, { deletedAt: at, updatedAt: at }, 'Move to Trash')),
    restore: (nodeIds, at) => run(db => commitNodes(db, nodeIds, { deletedAt: null, updatedAt: at }, 'Restore from Trash')),
    move: (node, parentNodeId, at) => run(db => commitNodes(db, [node.id], { parentNodeId, updatedAt: at }, 'Move')),
    saveReading: (nodeId, reading, _at, historyOrder) => run(async db => {
      if (!reading) return clearCompanionHistoryLearning(db, 'node_reading', nodeId);
      await saveIosReadingWithDb(db, { node_id: nodeId, reading_json: JSON.stringify(toReadingPayload(reading as never)),
        ...(historyOrder ? { historyOrder: true } : {}) });
    }),
    review: (nodeId, opId, grade, at) => run(async db => {
      await saveIosReviewWithDb(db, { node_id: nodeId, review_json: '{}',
        review_log_json: JSON.stringify({ opId, grade, schedulerVersion: 'fsrs-6', reviewedAt: at }) });
    })
  };
}
