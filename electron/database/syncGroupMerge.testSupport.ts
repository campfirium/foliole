import { expect } from 'vitest';

import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { readFramedSyncInventory } from '../../lib/core/sync/framedSyncInventoryRead.js';
import { bindParentOrderWriterWithDbPort } from '../../lib/core/sync/parentOrderWriter.js';
import { runRequestSyncDatabaseRound } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { SYNC_GROUP_MERGE_TOMBSTONES_SQL } from '../../lib/core/sync/syncGroupMerge.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { requestNodeRound, restoreFixture, transfer, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { desktopSyncGroupMergeStatements } from './syncGroupMergeState.js';
import { textBranch } from './topicTextState.testSupport.js';

const HOUR = 60 * 60_000;
export const before = (minutes: number) => new Date(Date.now() - HOUR + minutes * 60_000).toISOString();
export const afterMerge = () => new Date(Date.now() + HOUR).toISOString();
export const STARTERS = ['joining device', 'group member'];

/** Deletes for good on one side, an hour before the merge. */
export function permanentlyDelete(peer: RestorePeer, ...nodeIds: string[]) {
  peer.sqlite.exec("ATTACH DATABASE ':memory:' AS search");
  const driver = createBetterSqlite3Driver(peer.sqlite);
  initializeWorkspaceSearchSidecar({ sqlite: peer.sqlite, driver });
  deleteNodesPermanently(driver, { nodeIds, deletedAt: before(1) });
}

/** A joining library and a group member, sharing whatever the test seeds into both. */
export async function mergeFixture() {
  const fixture = await restoreFixture();
  const joiner = fixture.peer('source');
  const group = fixture.peer('target');
  for (const peer of [joiner, group]) {
    peer.sqlite.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('host_name', ?, 'now')")
      .run(JSON.stringify(peer.id));
    await bindParentOrderWriterWithDbPort(peer.db, { deviceAnchor: peer.id, libraryPath: peer.file });
  }
  return { joiner, group, close: () => fixture.close(),
    async share(...records: NativeSyncNodeRecord[]) {
      for (const record of records) {
        await apply(joiner, record);
        await apply(group, record);
      }
    },
    merge: (keepOwnReadwiseSetup = false) => merge(joiner, keepOwnReadwiseSetup),
    sync: (starter: string) => sync(starter, joiner, group),
    syncObjects: (starter: string, ...types: string[]) => syncObjects(
      starter === 'joining device' ? [joiner, group] : [group, joiner], types) };
}

/** Request rounds over the named object types; nothing may still fail once they settle. */
async function syncObjects([source, target]: RestorePeer[], types: string[]) {
  let failures: string[] = [];
  for (let attempt = 0; attempt < 3; attempt++) failures = await objectRound(source!, target!, types);
  expect(failures).toEqual([]);
}

async function objectRound(source: RestorePeer, target: RestorePeer, types: string[]) {
  const entries = async (peer: RestorePeer) =>
    (await readFramedSyncInventory(peer.db)).filter((entry) => types.includes(entry.objectType));
  const failures: string[] = [];
  await runRequestSyncDatabaseRound({
    exchangeInventory: async () => ({ local: await entries(source), remote: await entries(target) }),
    transferObjects: async (differences) => {
      const results = [];
      for (const difference of differences) {
        const [sender, receiver] = difference.direction === 'local_to_remote' ? [source, target] : [target, source];
        let error = '';
        try {
          await transfer(sender, receiver, { groupId: 'group', overwriteId: 'unused', providerDeviceId: sender.id,
            providerLibraryEpoch: sender.epoch, receiverDeviceId: receiver.id, receiverLibraryEpoch: receiver.epoch },
          difference, receiver.desktop);
        } catch (failure) { error = failure instanceof Error ? failure.message : String(failure); }
        results.push({ requestId: new Uint8Array(16), objectType: difference.objectType, globalId: difference.globalId, error });
      }
      return results;
    },
    reportObjectError: (_difference, error) => { failures.push(error instanceof Error ? error.message : String(error)); }
  });
  return failures;
}

export interface Change { body?: string; trashedAt?: string; parentId?: string; folder?: boolean }

export function version(nodeId: string, versionId: string, parent?: NativeSyncNodeRecord, change: Change = {}) {
  const body = change.body ?? parent?.body_text ?? `Body ${nodeId}`;
  const record = textBranch(versionId, body, parent, change.trashedAt ?? before(parent ? 2 : 0));
  record.object_id = nodeId;
  record.snapshot = { ...record.snapshot, id: nodeId, title: nodeId, deleted_at: change.trashedAt ?? null,
    parent_id: change.parentId ?? parent?.snapshot.parent_id ?? null,
    kind: change.folder ? 'folder' : parent?.snapshot.kind ?? 'topic' };
  // A version that leaves the body alone keeps pointing at the version that wrote it.
  if (parent && change.body === undefined) record.snapshot.text_selection = parent.snapshot.text_selection!;
  return record;
}

export function apply(peer: RestorePeer, ...records: NativeSyncNodeRecord[]) {
  return applyConvergentSyncNodesWithDbPort(peer.db, records, { collectVersionPayloads: false });
}

/** Runs what the join commit writes for a merging join. */
function merge(joiner: RestorePeer, keepOwnReadwiseSetup: boolean) {
  const adoption = { groupId: 'group', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
    providerDeviceId: 'target', providerDeviceName: 'group', providerPlatform: 'desktop' };
  const discardedNodeIds = joiner.sqlite.prepare(SYNC_GROUP_MERGE_TOMBSTONES_SQL).pluck().all() as string[];
  for (const statement of desktopSyncGroupMergeStatements({ adoption, keepOwnReadwiseSetup,
    committedAt: new Date().toISOString(),
    discardedNodeIds, conflictTitles: { root: 'Conflicts', kept: 'Group deleted', discarded: 'Local deleted', restored: 'Trash differs' } })) {
    joiner.sqlite.prepare(statement.sql).run(...statement.params as unknown[]);
  }
}

function state(peer: RestorePeer) {
  const rows = peer.sqlite.prepare(`SELECT id, content, deleted_at IS NOT NULL AS trashed FROM nodes
    WHERE id NOT LIKE 'special-%' AND virtual_filter IS NULL AND parent_id IS NOT 'special-virtual-root' ORDER BY id`).all() as
    { id: string; content: string; trashed: number }[];
  return Object.fromEntries(rows.map((row) => [row.id, row.trashed ? 'trashed' : row.content]));
}

async function sync(starter: string, joiner: RestorePeer, group: RestorePeer) {
  const joinerErrors: string[] = [];
  let settled: string[] = [];
  for (let round = 0; round < 3; round++) {
    settled = [];
    await (starter === 'joining device'
      ? requestNodeRound(joiner, group, settled) : requestNodeRound(group, joiner, settled));
    joinerErrors.push(...settled.filter((error) => !error.startsWith('sync_node_apply_blocked')));
  }
  // A member may refuse once while the other side is still behind; nothing else may fail or keep failing.
  expect(joinerErrors).toEqual([]);
  expect(settled).toEqual([]);
  expect(state(group)).toEqual(state(joiner));
  return state(joiner);
}
