// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { readFramedSyncInventory, readFramedSyncOverwriteInventory, readRequestSyncInventorySnapshot }
  from '../../lib/core/sync/framedSyncInventoryRead.js';
import { runRequestSyncDatabaseRound, type RequestSyncDatabaseRoundPort } from '../../lib/core/sync/requestSyncDatabaseRound.js';
import { runRequestSyncOverwriteRound } from '../../lib/core/sync/requestSyncOverwriteRound.js';
import { loadSyncGroupCoverage } from '../../lib/core/sync/syncGroupCoverageStore.js';
import { beginSyncGroupLocalAdoption, syncGroupLocalPublicationBlockReason } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { loadSyncGroupOverwriteProgress, prepareSyncGroupOverwrite, type SyncGroupOverwriteProgress }
  from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import { loadPeerSyncUnsyncedItems, updateSyncUnsyncedItems } from '../../lib/core/sync/syncUnsyncedItems.js';

import { context, prepare, restoreFixture, time, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { deliverBatch } from './syncEdgeLibrary.testSupport.js';
import { textBranch } from './topicTextState.testSupport.js';

const BODY = 'Recoverable body';
let fixture: Awaited<ReturnType<typeof restoreFixture>>;
let source: RestorePeer;
let target: RestorePeer;

beforeEach(async () => {
  fixture = await restoreFixture();
  source = fixture.peer('source');
  target = fixture.peer('target');
  joinedDaysAgo(0);
});
afterEach(() => fixture.close());

function joinedDaysAgo(days: number) {
  target.sqlite.prepare('UPDATE sync_group_devices SET joined_at = ?').run(new Date(Date.now() - days * 86_400_000).toISOString());
}

async function addNode(peer: RestorePeer, id: string, body: string, parentId: string | null = null) {
  const record = textBranch(`${id}-${peer.id}`, body, undefined, time);
  await applySyncNodesWithDbPort(peer.db, [{ ...record, object_id: id,
    snapshot: { ...record.snapshot, id, parent_id: parentId } }]);
}

/** The source still lists the current version but has lost its text. */
function loseBody(peer: RestorePeer, id: string) {
  peer.sqlite.prepare(`UPDATE node_sync_versions SET body_text = NULL,
    snapshot_json = json_set(snapshot_json, '$.content', NULL) WHERE object_id = ?`).run(id);
}
function repairBody(peer: RestorePeer, id: string) {
  peer.sqlite.prepare(`UPDATE node_sync_versions SET body_text = ?,
    snapshot_json = json_set(snapshot_json, '$.content', ?) WHERE object_id = ?`).run(BODY, BODY, id);
}

async function begin(mode: 'adoption' | 'restore') {
  if (mode === 'restore') return prepare(source, target, 'overwrite');
  await beginSyncGroupLocalAdoption(target.db, { groupId: 'group', libraryEpoch: 'overwrite', providerDeviceId: 'source',
    providerDeviceName: 'Source', providerPlatform: 'mac', endpointUrl: 'http://localhost:1' });
  const progress = { groupId: 'group', overwriteId: 'overwrite', providerDeviceId: source.deviceId,
    providerLibraryEpoch: source.epoch, receiverDeviceId: target.deviceId, receiverLibraryEpoch: 'overwrite' };
  await prepareSyncGroupOverwrite(target.db, progress);
  return progress;
}

const recordUnsynced: NonNullable<RequestSyncDatabaseRoundPort['recordUnsynced']> = update =>
  updateSyncUnsyncedItems(target.host, source.deviceId, update);

function overwrite(progress: SyncGroupOverwriteProgress, patch: Partial<RequestSyncDatabaseRoundPort> = {}) {
  return runRequestSyncOverwriteRound(target.host, progress, {
    exchangeInventory: async () => ({ local: await readFramedSyncOverwriteInventory(target.db, context(progress)),
      remote: await readRequestSyncInventorySnapshot(source.db) }),
    transferObjects: differences => deliverBatch(source, target, differences),
    reportObjectError: () => undefined, recordUnsynced, ...patch });
}

/** The ordinary round that follows; returns what it sent back to the source. */
async function ordinary() {
  const sent: string[] = [];
  const result = await runRequestSyncDatabaseRound({
    exchangeInventory: async () => ({ local: await readFramedSyncInventory(target.db), remote: await readFramedSyncInventory(source.db) }),
    transferObjects: async differences => {
      if (differences[0]?.direction === 'remote_to_local') return deliverBatch(source, target, differences);
      sent.push(...differences.map(item => `${item.objectType}/${item.globalId}`));
      return deliverBatch(target, source, differences);
    },
    reportObjectError: () => undefined, recordUnsynced });
  return { result, sent };
}

const nodeIds = (peer: RestorePeer) => peer.sqlite.prepare(
  "SELECT id FROM nodes WHERE id NOT LIKE 'special-%' ORDER BY id").pluck().all();
const unsynced = async () => (await loadPeerSyncUnsyncedItems(target.db, source.deviceId))
  .map(item => `${item.objectType}/${item.globalId}:${item.code}`);
const covered = async () => (await loadSyncGroupCoverage(target.db, 'group')).cells;
const tombstones = (peer: RestorePeer) => peer.sqlite.prepare('SELECT node_id FROM node_sync_tombstones').all();

it.each(['adoption', 'restore'] as const)('finishes %s without a topic whose text the source lost, then picks it up', async mode => {
  await addNode(source, 'bad', BODY);
  await addNode(source, 'child', 'Child of the bad topic', 'bad');
  await addNode(source, 'grandchild', 'Deeper', 'child');
  await addNode(source, 'good', 'Good topic');
  loseBody(source, 'bad');
  // An older copy of the same topic that only this device has.
  await addNode(target, 'bad', 'Before joining');
  await addNode(target, 'own', 'Only here before joining');
  const progress = await begin(mode);

  expect(await overwrite(progress)).toMatchObject({ complete: true, pending: 3, onlyRejectedObjectsPending: true });
  expect(await loadSyncGroupOverwriteProgress(target.db)).toBeNull();
  expect(await syncGroupLocalPublicationBlockReason(target.db)).toBeNull();
  expect(nodeIds(target)).toEqual(['good']);
  expect(await covered()).toEqual({});
  expect(await unsynced()).toEqual(['node/bad:sync_item_unready', 'node/child:sync_item_waiting_parent',
    'node/grandchild:sync_item_waiting_parent']);

  const { result, sent } = await ordinary();
  expect(result.complete).toBe(false);
  expect(sent).toEqual([]);
  expect(nodeIds(source)).toEqual(['bad', 'child', 'good', 'grandchild']);
  expect(tombstones(source)).toEqual([]);

  repairBody(source, 'bad');
  expect((await ordinary()).result.complete).toBe(true);
  expect(nodeIds(target)).toEqual(['bad', 'child', 'good', 'grandchild']);
  expect(target.sqlite.prepare("SELECT content FROM nodes WHERE id = 'bad'").pluck().get()).toBe(BODY);
  expect(await unsynced()).toEqual([]);
});

it.each(['adoption', 'restore'] as const)('finishes %s without a topic this device cannot write', async mode => {
  await addNode(source, 'bad', BODY);
  await addNode(source, 'child', 'Child', 'bad');
  await addNode(source, 'good', 'Good topic');
  const progress = await begin(mode);
  target.sqlite.exec(`CREATE TRIGGER refuse BEFORE INSERT ON nodes WHEN NEW.id = 'bad'
    BEGIN SELECT RAISE(ABORT, 'refused'); END`);
  expect(await overwrite(progress)).toMatchObject({ complete: true, pending: 2 });
  expect(nodeIds(target)).toEqual(['good']);
  expect(await covered()).toEqual({});
  expect(await unsynced()).toHaveLength(2);
  expect((await ordinary()).sent).toEqual([]);
  target.sqlite.exec('DROP TRIGGER refuse');
  expect((await ordinary()).result.complete).toBe(true);
  expect(nodeIds(target)).toEqual(['bad', 'child', 'good']);
  expect(await unsynced()).toEqual([]);
});

it.each(['adoption', 'restore'] as const)(
  'keeps a long-standing member receiving in %s rather than leaving it expired', async mode => {
    await addNode(source, 'bad', BODY);
    loseBody(source, 'bad');
    joinedDaysAgo(100);
    const progress = await begin(mode);
    expect((await overwrite(progress)).complete).toBe(false);
    expect(await loadSyncGroupOverwriteProgress(target.db)).toEqual(progress);
    // Rounds of a member that has left still count against this device.
    target.sqlite.exec("UPDATE sync_group_devices SET state = 'left', left_at = updated_at WHERE device_identity_key = 'observer'");
    expect((await overwrite(progress)).complete).toBe(false);
    // With one other member nobody can outrun this device, so it may finish.
    target.sqlite.exec("DELETE FROM sync_group_devices WHERE device_identity_key = 'observer'");
    expect((await overwrite(progress)).complete).toBe(true);
  });

it.each(['adoption', 'restore'] as const)('covers the source after %s when nothing is left out', async mode => {
  await addNode(source, 'good', 'Good topic');
  expect(await overwrite(await begin(mode))).toMatchObject({ complete: true, pending: 0 });
  expect(await covered()).toEqual({ source: { target: expect.any(String) }, target: { source: expect.any(String) } });
  expect(await unsynced()).toEqual([]);
});

it.each([
  ['a shared setting', 'setting', 'user_space:review_settings'],
  ['a retained system topic', 'node', 'special-inbox']
])('keeps receiving when %s fails', async (_name, objectType, globalId) => {
  await addNode(source, 'good', 'Good topic');
  const progress = await begin('adoption');
  const extra = { objectType, globalId, sharedStateHash: new Uint8Array(32).fill(1), frontierFactIds: [], requiredRelationIds: [],
    resourceHashes: [], reviewFactIds: [], stateFactIds: ['fact'] };
  const result = await overwrite(progress, {
    exchangeInventory: async () => ({ local: await readFramedSyncOverwriteInventory(target.db, context(progress)),
      remote: [...await readRequestSyncInventorySnapshot(source.db), extra].sort((a, b) =>
        `${a.objectType}\0${a.globalId}` < `${b.objectType}\0${b.globalId}` ? -1 : 1) }),
    transferObjects: async differences => {
      const bad = differences.filter(item => item.globalId === globalId);
      const rest = await deliverBatch(source, target, differences.filter(item => item.globalId !== globalId));
      return differences.map(item => bad.includes(item)
        ? { requestId: new Uint8Array(16), objectType, globalId, error: 'request_sync_object_write_rejected:refused' } : rest.shift()!);
    } });
  expect(result.complete).toBe(false);
  expect(await loadSyncGroupOverwriteProgress(target.db)).toEqual(progress);
});

it('keeps receiving when an unrelated topic changed at the source, beside one that is left out', async () => {
  await addNode(source, 'bad', BODY);
  await addNode(source, 'changing', 'Edited while being sent');
  loseBody(source, 'bad');
  const progress = await begin('adoption');
  let changed = false;
  const result = await overwrite(progress, { transferObjects: async differences => (await deliverBatch(source, target, differences))
    .map(item => { if (item.globalId !== 'changing') return item; changed = true; return { ...item, error: 'framed_sync_source_changed' }; }) });
  expect(changed).toBe(true);
  expect(result.complete).toBe(false);
  expect((await overwrite(progress)).complete).toBe(true);
  expect(nodeIds(target)).toEqual(['changing']);
});

it('keeps receiving when the left-out topic was repaired before the closing comparison', async () => {
  await addNode(source, 'bad', BODY);
  loseBody(source, 'bad');
  const progress = await begin('adoption');
  expect((await overwrite(progress, { transferObjects: async differences => {
    const results = await deliverBatch(source, target, differences);
    repairBody(source, 'bad');
    return results;
  } })).complete).toBe(false);
  expect(await overwrite(progress)).toMatchObject({ complete: true, pending: 0 });
  expect(nodeIds(target)).toEqual(['bad']);
});

it('fails instead of finishing when the source as a whole cannot publish', async () => {
  await addNode(source, 'good', 'Good topic');
  const progress = await begin('adoption');
  await expect(overwrite(progress, { transferObjects: async () => { throw new Error('sync_group_restore_pending'); } }))
    .rejects.toThrow('sync_group_restore_pending');
  expect(await loadSyncGroupOverwriteProgress(target.db)).toEqual(progress);
});
