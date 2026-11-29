import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../../../../electron/database/betterSqliteDbPort';
import { initiateDesktopSyncGroupDeviceRemoval,
  loadDesktopSyncGroupMemberState } from '../../../../../electron/database/syncGroupMemberStateStore';
import { bindRejoinConnection, closeRejoinDatabases, daysAgo, deviceId, group, identities, JOINER, leave, PROVIDER, rejoin, stateOf,
  THIRD, use, workgroupKey } from '../../../../../electron/database/syncGroupMergeRejoin.testSupport';
import { leaveDesktopSyncGroupDevice } from '../../../../../electron/database/syncGroupStore';
import { DESKTOP_SOURCE_SCHEMA_STATEMENTS } from '../../../../../lib/core/database/desktopSourceSchemaStatements';
import { FRAMED_SYNC_STAGING_SCHEMA } from '../../../../../lib/core/database/framedSyncStagingSchema';
import { NODE_VERSION_RETENTION_SCHEMA_STATEMENTS } from '../../../../../lib/core/database/nodeVersionRetentionSchemaStatements';
import { SYNC_GROUP_RESTORE_SCHEMA_STATEMENTS } from '../../../../../lib/core/database/syncGroupRestoreSchemaStatements';
import { SYNC_GROUP_SCHEMA_STATEMENTS } from '../../../../../lib/core/database/syncGroupSchemaStatements';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { finishSyncGroupLocalAdoption, loadSyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import type { SyncGroupMemberStatePayload } from '../../../../../lib/platform/syncGroupMemberStateContract';

import { applyCompanionSyncGroupMemberState } from './syncGroupMemberStateStore';
import { joinCompanionSyncGroup, leaveCompanionSyncGroupDevice } from './syncGroupStore';

const phone = vi.hoisted(() => ({ driver: null as unknown as DbPort }));

const connection = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../../../../electron/database/connection.js', () => ({ openDatabaseConnection: () => connection.current }));
bindRejoinConnection(connection);
vi.mock('../runtime/iosCompanionDatabaseBootstrap', () => ({
  getIosCompanionDatabaseOwner: () => ({
    read: <T>(task: (driver: DbPort) => T) => task(phone.driver),
    runWriter: <T>(task: (driver: DbPort) => T) => task(phone.driver)
  })
}));
let sqlite: Database.Database;

/** A phone library, which has no desktop settings table. */
beforeEach(() => {
  sqlite = new Database(':memory:');
  for (const statement of [...FRAMED_SYNC_STAGING_SCHEMA, ...DESKTOP_SOURCE_SCHEMA_STATEMENTS,
    ...SYNC_GROUP_SCHEMA_STATEMENTS, ...SYNC_GROUP_RESTORE_SCHEMA_STATEMENTS,
    ...NODE_VERSION_RETENTION_SCHEMA_STATEMENTS]) sqlite.exec(statement);
  sqlite.exec('CREATE TABLE sync_delivery_receipts (peer_id TEXT)');
  sqlite.exec('CREATE TABLE sync_peer_cursors (peer_id TEXT)');
  phone.driver = createBetterSqliteDbPort(sqlite);
});
afterEach(() => { sqlite.close(); closeRejoinDatabases(); });

const joinArgs = (local: number, other: number) => ({ mode: 'use-group' as const, endpointUrl: 'http://provider',
  device: identities[local]!, deviceName: String(local), displayName: 'group', platform: 'ios-capacitor',
  provider: { device: identities[other]!, deviceName: String(other), platform: 'darwin' }, workgroupKey });

const joinedAt = (index: number) => sqlite.prepare('SELECT joined_at FROM sync_group_devices WHERE device_identity_key = ?')
  .pluck().get(deviceId(index)) as string;
const backdate = (index: number) => sqlite.prepare('UPDATE sync_group_devices SET joined_at = ? WHERE device_identity_key = ?')
  .run(daysAgo(200), deviceId(index));

async function phoneAsThird() {
  await joinCompanionSyncGroup(joinArgs(THIRD, PROVIDER));
  await finishSyncGroupLocalAdoption(phone.driver, (await loadSyncGroupLocalAdoption(phone.driver))!);
}

async function receive(state: SyncGroupMemberStatePayload, sender: number) {
  return applyCompanionSyncGroupMemberState(state, deviceId(sender));
}

const phoneView = () => sqlite.prepare('SELECT state FROM sync_group_devices WHERE device_identity_key = ?')
  .pluck().get(deviceId(JOINER));

it.each(['was removed', 'is still there'])('lets a phone third device take the member back when the provider %s', async (provider) => {
  const [desktopProvider, joiner] = group();
  await phoneAsThird();
  await receive(stateOf(joiner), JOINER);
  sqlite.prepare(`INSERT INTO node_version_device_revisions (group_id, device_identity_key, library_epoch,
    proof_revision, pack_id, updated_at) VALUES ('group-1', ?, 'epoch-1', 1, 'round', 'now')`).run(deviceId(JOINER));
  await receive(leave(joiner, desktopProvider), JOINER);
  expect(phoneView()).toBe('left');
  rejoin(joiner, desktopProvider);
  if (provider === 'was removed') {
    use(joiner);
    initiateDesktopSyncGroupDeviceRemoval(deviceId(PROVIDER));
  }
  const state = stateOf(joiner);

  expect((await receive(state, JOINER)).normal_sync_ready).toBe(true);
  expect(phoneView()).toBe('active');
  expect((await receive(stateOf(joiner), JOINER)).normal_sync_ready).toBe(true);
});

it('dates a new membership when a phone joins again', async () => {
  await phoneAsThird();
  backdate(THIRD);
  backdate(PROVIDER);
  await leaveCompanionSyncGroupDevice();
  const before = daysAgo(0);
  await joinCompanionSyncGroup(joinArgs(THIRD, PROVIDER));

  expect(joinedAt(THIRD) >= before).toBe(true);
  // The provider's date is the provider's to report, not this phone's clock.
  expect(joinedAt(PROVIDER) < before).toBe(true);
});

it('hears the provider leave although the phone dated its row at joining', async () => {
  const [desktopProvider] = group();
  await phoneAsThird();
  // Later than the provider's own date, and safely before it leaves.
  sqlite.prepare('UPDATE sync_group_devices SET joined_at = ? WHERE device_identity_key = ?')
    .run(daysAgo(0.5), deviceId(PROVIDER));
  await receive(stateOf(desktopProvider), PROVIDER);
  use(desktopProvider);
  leaveDesktopSyncGroupDevice(deviceId(PROVIDER));
  await receive(loadDesktopSyncGroupMemberState({ groupId: 'group-1', senderDeviceId: deviceId(PROVIDER) }), PROVIDER);

  expect(sqlite.prepare('SELECT state FROM sync_group_devices WHERE device_identity_key = ?')
    .pluck().get(deviceId(PROVIDER))).toBe('left');
});
