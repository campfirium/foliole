// @vitest-environment node
import { promises as fs } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../../../../../electron/database/betterSqliteDbPort.js';
import { postCompanionRequestFixture } from '../../../../../../electron/sync/companionRequestSyncHttp.testSupport.js';
import { createDesktopFramedSyncFiles } from '../../../../../../electron/sync/desktopFramedSyncFiles.js';
import { createDesktopFramedSyncTwoProcessFixture, readDesktopFramedSyncLibraryEvidence }
  from '../../../../../../electron/sync/desktopFramedSyncTwoProcess.testSupport.js';
import { createDesktopSyncGroupSignedHeaders } from '../../../../../../electron/sync/desktopSyncGroupSignedHeaders.js';
import type { DbPort } from '../../../../../../lib/core/sync/dbPort.js';
import type { FramedSyncFilePort } from '../../../../../../lib/core/sync/framedSyncFilePort.js';
import { loadSyncGroupOverwriteProgress } from '../../../../../../lib/core/sync/syncGroupOverwriteProgress.js';
import { loadLatestSyncGroupRestoreEvent, receiveSyncGroupRestoreEvent } from '../../../../../../lib/core/sync/syncGroupRestoreEvents.js';
import { CURRENT_SYNC_PROTOCOL_DESCRIPTOR } from '../../../../../../lib/platform/syncProtocolContract.js';
import { syncCompanionIdentityObjects } from '../syncGroupIdentityCompanionResult.js';

const native = vi.hoisted(() => ({ db: null as DbPort | null, files: null as FramedSyncFilePort | null,
  post: vi.fn(), sign: vi.fn() }));
vi.mock('../../../companionWorkspaceRuntimeRepository', () => ({ FolioleCompanionSync: {
  postRequestSyncHttp: native.post, signCompanionSyncRequest: native.sign
} }));
vi.mock('../../runtime/iosCompanionDatabaseBootstrap', async () => {
  const { CompanionNodePriorityState } = await import('../../runtime/companionNodePriorityState');
  const priorities = new CompanionNodePriorityState();
  const owner = {
    databasePath: '/fixture',
    get nodePriorityRevision() { return priorities.revision; },
    readNodePriorities: priorities.read.bind(priorities),
    readNodeIndex: priorities.readIndex.bind(priorities),
    readNodeOrder: priorities.readOrder.bind(priorities),
    readNodeMetadata: priorities.readMetadata.bind(priorities),
    refreshNodePriorities: (scope: Parameters<typeof priorities.refresh>[1], db = native.db!) => priorities.refresh(db, scope),
    clearNodePriorities: () => priorities.clear(),
    read: (task: (db: DbPort) => unknown) => task(native.db!),
    readSnapshot: (task: (db: DbPort) => unknown) => task(native.db!),
    runWriter: (task: (db: DbPort) => unknown) => task(native.db!)
  };
  return { getIosCompanionDatabaseOwner: () => owner };
});
vi.mock('../../runtime/companionFramedPayloadBudget.js', () => ({ companionFramedFileOwner: () => ({
  library_key: '/fixture', generation_id: 'generation'
}) }));
vi.mock('./companionFramedSyncFiles.js', () => ({
  currentCompanionFramedSyncFiles: () => native.files!, createCompanionFramedSyncFiles: () => native.files!
}));
vi.mock('../../../appLifecycle.js', () => ({ readNativeAppActiveState: async () => true,
  subscribeNativeAppEnteredBackground: async () => () => undefined,
  subscribeNativeAppBackground: async () => () => undefined }));

import { rememberCompanionRequestSyncPeerState } from './companionRequestSyncPeerState.js';

let bridge: { sqlite: Database.Database; db: DbPort } | undefined;
let fixture: Awaited<ReturnType<typeof createDesktopFramedSyncTwoProcessFixture>> | undefined;
afterEach(async () => {
  native.db = null;
  bridge?.sqlite.close();
  if (fixture) {
    await Promise.allSettled([fixture.left.close(), fixture.right.close()]);
    await fs.rm(fixture.root, { recursive: true, force: true });
  }
  vi.resetAllMocks();
});

it('resumes companion request restore after a storage failure and finishes it without a refused object', { meta: { calibratedMs: 30_000 } }, async () => {
  fixture = await createDesktopFramedSyncTwoProcessFixture(undefined, true);
  const sqlite = new Database(fixture.leftSnapshot.databasePath);
  sqlite.exec('CREATE TABLE IF NOT EXISTS companion_meta (key TEXT PRIMARY KEY, value TEXT, updated_at TEXT)');
  bridge = { sqlite, db: createBetterSqliteDbPort(sqlite) };
  native.db = bridge.db;
  await bridge.db.run("INSERT INTO companion_meta VALUES ('host_name', 'Mobile', 'now')");
  native.files = createDesktopFramedSyncFiles(path.join(fixture.root, 'mobile-files'));
  native.post.mockImplementation(input => postCompanionRequestFixture(native.files!, input));
  native.sign.mockImplementation(input => ({ headers: createDesktopSyncGroupSignedHeaders({
    groupId: input.sync_group_id, localDeviceId: fixture!.leftSnapshot.deviceId, method: input.method,
    pathWithQuery: input.path_with_query, bodySha256: input.body_hash, secret: Buffer.alloc(32, 7).toString('base64url')
  }) }));
  await fixture.left.seed({ content: 'Old library', nodeId: 't326-old', title: 'Old' });
  await fixture.right.seed({ content: 'First restored body', nodeId: 't326-a', title: 'First' });
  await fixture.right.seed({ content: 'Second complete body 中😀', nodeId: 't326-b', title: 'Second' });
  const event = { group_id: 't326-group', restore_id: 'request-mobile-restore',
    restored_at: '2026-10-07T08:00:00.000Z', source_device_identity_key: fixture.rightSnapshot.deviceId };
  await fixture.right.invoke('publish_identity_restore', { mode: 'restore', peerOrigin: fixture.leftSnapshot.origin,
    peerDeviceId: fixture.leftSnapshot.deviceId, restoreId: event.restore_id });
  await receiveSyncGroupRestoreEvent(bridge.db, event);
  rememberCompanionRequestSyncPeerState({ contract_version: 3, group_id: event.group_id,
    sender_device_identity_key: event.source_device_identity_key, library_epoch: event.restore_id,
    proof_revision: 0, source_proof_revisions: {}, devices: [], removals: [], restore: { event, applied: true } }, true);
  const options = { restoreId: event.restore_id, framedPeer: { deviceId: fixture.rightSnapshot.deviceId,
    libraryEpoch: event.restore_id, protocolVersion: CURRENT_SYNC_PROTOCOL_DESCRIPTOR.version } };
  const failSecond = (message: string) => bridge!.sqlite.exec(`DROP TRIGGER IF EXISTS reject_second;
    CREATE TRIGGER reject_second BEFORE INSERT ON nodes
    WHEN NEW.id = 't326-b' BEGIN SELECT RAISE(ABORT, '${message}'); END`);
  failSecond('database or disk is full');
  await expect(syncCompanionIdentityObjects(fixture.rightSnapshot.origin, options)).rejects.toThrow('database or disk is full');
  expect(await loadSyncGroupOverwriteProgress(bridge.db)).not.toBeNull();
  failSecond('second_object_failed');
  const partial = await syncCompanionIdentityObjects(fixture.rightSnapshot.origin, options);
  expect(partial).toMatchObject({ remainingStructureChangeCount: 1 });
  expect(await loadSyncGroupOverwriteProgress(bridge.db)).toBeNull();
  expect(await bridge.db.query("SELECT id, content FROM nodes WHERE id IN ('t326-a', 't326-b', 't326-old')"))
    .toEqual([{ id: 't326-a', content: 'First restored body' }]);
  bridge.sqlite.exec(`DROP TRIGGER reject_second;
    CREATE TRIGGER reject_reset BEFORE DELETE ON nodes WHEN OLD.id = 't326-a'
    BEGIN SELECT RAISE(ABORT, 'received_object_erased'); END`);
  // The restore is applied, so the next run no longer carries its ID.
  const result = await syncCompanionIdentityObjects(fixture.rightSnapshot.origin, { framedPeer: options.framedPeer });
  expect(result.remainingStructureChangeCount).toBe(0);
  expect(await loadSyncGroupOverwriteProgress(bridge.db)).toBeNull();
  expect((await loadLatestSyncGroupRestoreEvent(bridge.db, event.group_id))?.applied).toBe(true);
  const expected = [expect.objectContaining({ id: 't326-a', content: 'First restored body' }),
    expect.objectContaining({ id: 't326-b', content: 'Second complete body 中😀' })];
  expect(readDesktopFramedSyncLibraryEvidence(fixture.leftSnapshot.databasePath).nodes).toEqual(expected);
  const restarted = await fixture.restartLeft();
  expect(readDesktopFramedSyncLibraryEvidence(restarted.snapshot.databasePath).nodes).toEqual(expected);
});
