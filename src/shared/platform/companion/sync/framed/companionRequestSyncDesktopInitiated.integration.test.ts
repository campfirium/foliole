// @vitest-environment node
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { restoreFixture, type RestorePeer } from '../../../../../../electron/database/requestSyncRestoreRecovery.testSupport.js';
import { textBranch } from '../../../../../../electron/database/topicTextState.testSupport.js';
import { createDesktopFramedSyncFiles } from '../../../../../../electron/sync/desktopFramedSyncFiles.js';
import { createDesktopRequestSyncExchange } from '../../../../../../electron/sync/desktopRequestSyncExchange.js';
import { exchangeDesktopRequestSyncInventory } from '../../../../../../electron/sync/desktopRequestSyncInventoryHttp.js';
import { groupKey, state } from '../../../../../../electron/sync/requestSyncDatabaseHttp.testSupport.js';
import { computeNodeSyncHash } from '../../../../../../lib/core/database/nodeSyncHash.js';
import { nodeSyncSnapshotHashMetadata } from '../../../../../../lib/core/database/nodeSyncSnapshotMetadata.js';
import type { DbPort } from '../../../../../../lib/core/sync/dbPort.js';
import { FRAMED_SYNC_PROTOCOL_VERSION } from '../../../../../../lib/core/sync/framedSyncContract.js';
import type { FramedSyncFilePort } from '../../../../../../lib/core/sync/framedSyncFilePort.js';
import { transferRequestSyncBatch } from '../../../../../../lib/core/sync/requestSyncBatchExchange.js';
import { runRequestSyncDatabaseRound } from '../../../../../../lib/core/sync/requestSyncDatabaseRound.js';
import { withRequestSyncPeerRound, type RequestSyncPeerRound } from '../../../../../../lib/core/sync/requestSyncPeerRound.js';
import { upsertRemoteVersion } from '../../../../../../lib/core/sync/syncNodeApplyAcceptedRemote.js';
import { applySyncNodesWithDbPort } from '../../../../../../lib/core/sync/syncNodeApplyExecutor.js';
import { applyRemoteNodeTombstone } from '../../../../../../lib/core/sync/syncNodeTombstoneApply.js';
import { createSyncPeerRoundOwnership } from '../../../../../../lib/core/sync/syncPeerRoundOwnership.js';
import type { NativeSyncNodeRecord } from '../../../../../../lib/platform/nativeSyncContract.js';
import { getIosCompanionDatabaseOwner } from '../../runtime/iosCompanionDatabaseBootstrap.js';

import { startPhoneRoute } from './companionRequestSyncDesktopInitiated.testSupport.js';
import { rememberCompanionRequestSyncPeerState } from './companionRequestSyncPeerState.js';
import { closeCompanionSyncPeerRounds } from './companionSyncPeerRounds.js';

const runtime = vi.hoisted(() => ({ db: undefined as DbPort | undefined, files: undefined as FramedSyncFilePort | undefined }));
const databaseOwner = {
  databasePath: '/test-library',
  runWriter: <T>(task: (db: DbPort) => Promise<T>) => task(runtime.db!),
  read: <T>(task: (db: DbPort) => Promise<T>) => task(runtime.db!),
  readSnapshot: <T>(task: (db: DbPort) => Promise<T>) => task(runtime.db!)
};
vi.mock('../../runtime/iosCompanionDatabaseBootstrap.js', () => ({ getIosCompanionDatabaseOwner: () => databaseOwner }));
vi.mock('../../runtime/companionFramedPayloadBudget.js', () => ({ companionFramedFileOwner: () => ({
  library_key: '/test-library', generation_id: 'generation'
}) }));
vi.mock('./companionFramedSyncFiles.js', () => ({ currentCompanionFramedSyncFiles: () => runtime.files! }));
vi.mock('../../../appLifecycle.js', () => ({ readNativeAppActiveState: async () => true,
  subscribeNativeAppEnteredBackground: async () => () => undefined,
  subscribeNativeAppBackground: async () => () => undefined }));

const secret = Buffer.from(groupKey).toString('base64url');
let libraries: Awaited<ReturnType<typeof restoreFixture>>;
let desktop: RestorePeer;
let phone: RestorePeer;
let route: Awaited<ReturnType<typeof startPhoneRoute>>;

beforeEach(async () => {
  libraries = await restoreFixture();
  desktop = libraries.peer('source');
  phone = await libraries.companionPeer('target');
  phone.sqlite.prepare("UPDATE sync_groups SET workgroup_key = ? WHERE group_id = 'group'").run(secret);
  runtime.db = phone.db;
  runtime.files = createDesktopFramedSyncFiles(path.join(libraries.root, 'phone-files'));
  route = await startPhoneRoute(runtime.files, { library_key: '/test-library', generation_id: 'generation' }, ['source', 'target']);
});

afterEach(async () => {
  closeCompanionSyncPeerRounds(getIosCompanionDatabaseOwner());
  rememberCompanionRequestSyncPeerState(state('source'), false);
  await route.close();
  await libraries.close();
});

it('rejects a computer round while the phone has no member state for the computer', async () => {
  await edit(desktop, 'from-desktop', 'desktop-v1');
  await expect(desktopRound()).rejects.toThrow('framed_sync_http_400:sync_group_member_state_required');
  expect(route.log).toMatchObject([{ mode: 'inventory', error: 'sync_group_member_state_required' }]);
  expect(await nodeIds(phone)).toEqual([]);
});

it('moves edits and deletions both ways in computer-initiated rounds and finishes each round', async () => {
  rememberCompanionRequestSyncPeerState(state('source'), true);
  const kept = { desktop: await edit(desktop, 'from-desktop', 'desktop-v1'),
    phone: await edit(phone, 'from-phone', 'phone-v1') };
  const doomed = { desktop: await edit(desktop, 'deleted-on-desktop', 'desktop-doomed'),
    phone: await edit(phone, 'deleted-on-phone', 'phone-doomed') };
  const all = ['deleted-on-desktop', 'deleted-on-phone', 'from-desktop', 'from-phone'];

  await expectCompleteRound();
  expect(await nodeIds(desktop)).toEqual(all);
  expect(await nodeIds(phone)).toEqual(all);
  expect(await contents(phone)).toEqual(await contents(desktop));

  await edit(desktop, 'from-desktop', 'desktop-v2', kept.desktop);
  await edit(phone, 'from-phone', 'phone-v2', kept.phone);
  await remove(desktop, doomed.desktop, 'desktop-deleted');
  await remove(phone, doomed.phone, 'phone-deleted');

  await expectCompleteRound();
  const expected = [{ id: 'from-desktop', content: 'Body desktop-v2' }, { id: 'from-phone', content: 'Body phone-v2' }];
  expect(await contents(desktop)).toEqual(expected);
  expect(await contents(phone)).toEqual(expected);
  const tombstones = [{ node_id: 'deleted-on-desktop', version_id: 'desktop-deleted' },
    { node_id: 'deleted-on-phone', version_id: 'phone-deleted' }];
  for (const peer of [desktop, phone]) {
    expect(await peer.db.query('SELECT node_id, version_id FROM node_sync_tombstones ORDER BY node_id')).toEqual(tombstones);
  }
});

/** The ordinary (non-overwrite) path of the desktop round, without its global database connection. */
async function desktopRound() {
  const context = { groupId: 'group', protocolVersion: FRAMED_SYNC_PROTOCOL_VERSION,
    initiatorDeviceId: desktop.id, initiatorLibraryEpoch: desktop.epoch,
    responderDeviceId: phone.id, responderLibraryEpoch: phone.epoch } as const;
  const owner = createSyncPeerRoundOwnership(15_000);
  const id = crypto.randomUUID();
  const unconfirmed = vi.fn(async () => undefined);
  const peerRound: RequestSyncPeerRound = { id, lease: owner.acquireOutbound(phone.id, id)!, admitted: false,
    onUnconfirmedFinish: unconfirmed };
  const input = { context, groupKey, groupSecret: secret, endpointUrl: route.endpointUrl, peerRound };
  const exchange = createDesktopRequestSyncExchange(input);
  const host = desktop.host;
  const rejected: unknown[] = [];
  try {
    const result = await withRequestSyncPeerRound(exchange, peerRound, async () => {
      const database = await runRequestSyncDatabaseRound({
        exchangeInventory: () => exchangeDesktopRequestSyncInventory(host, input),
        transferObjects: differences => transferRequestSyncBatch(host, exchange, differences, { peerState: state(phone.id) }),
        reportObjectError: (_difference, error) => { rejected.push(error); }
      });
      if (database.complete) peerRound.databaseConfirmed = true;
      return database;
    });
    return { result, rejected, unconfirmed, id };
  } finally { owner.close(); }
}

async function expectCompleteRound() {
  const { result, rejected, unconfirmed, id } = await desktopRound();
  expect(rejected).toEqual([]);
  expect(result).toMatchObject({ complete: true, pending: 0 });
  expect(unconfirmed).not.toHaveBeenCalled();
  const requests = route.log.filter(entry => entry.roundId === id);
  expect(requests.filter(entry => entry.error)).toEqual([]);
  expect(requests.map(entry => entry.mode)).toEqual(expect.arrayContaining(['inventory', 'objects', 'pulls']));
  expect(requests[0]).toMatchObject({ roundMode: 'start' });
  expect(requests.at(-1)).toMatchObject({ mode: 'round_finish', roundMode: 'finish' });
}

async function edit(peer: RestorePeer, id: string, version: string, parent?: NativeSyncNodeRecord) {
  const value = textBranch(version, `Body ${version}`, parent);
  const record = { ...value, object_id: id, snapshot: { ...value.snapshot, id } };
  // The phone schema has no desktop search tables.
  await applySyncNodesWithDbPort(peer.db, [record], { enqueueSearchInvalidations: peer.desktop });
  return record;
}

async function remove(peer: RestorePeer, current: NativeSyncNodeRecord, version: string) {
  const deletedAt = new Date().toISOString();
  const value = textBranch(version, current.body_text!, current, deletedAt);
  const record = { ...value, object_id: current.object_id, is_tombstone: true,
    snapshot: { ...value.snapshot, id: current.object_id, deleted_at: deletedAt } };
  record.content_hash = computeNodeSyncHash({ ...nodeSyncSnapshotHashMetadata(record.snapshot), content: record.body_text! });
  await peer.db.transaction(async tx => {
    await upsertRemoteVersion(tx, record);
    await applyRemoteNodeTombstone(tx, record, false);
  });
}

function contents(peer: RestorePeer) {
  return peer.db.query<{ id: string; content: string }>(
    "SELECT id, content FROM nodes WHERE id NOT LIKE 'special-%' ORDER BY id");
}

async function nodeIds(peer: RestorePeer) {
  return (await contents(peer)).map(node => node.id);
}
