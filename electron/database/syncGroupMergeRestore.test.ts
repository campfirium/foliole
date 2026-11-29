import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { applyDesktopSyncGroupMemberState, loadDesktopSyncGroupMemberState } from './syncGroupMemberStateStore.js';
import { createDesktopSyncGroup, registerSyncGroupDevice } from './syncGroupStore.js';

const connection = vi.hoisted(() => ({ current: null as unknown as { driver: unknown } }));
vi.mock('./connection.js', () => ({ openDatabaseConnection: () => connection.current }));

const databases: Database.Database[] = [];
const identities = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222']
  .map((deviceAnchor, index) => createSyncGroupDeviceIdentity({
    device_anchor: deviceAnchor, group_id: 'group-1', library_path: `/library/${index}`, path_flavor: 'posix'
  }));

afterEach(() => databases.splice(0).forEach((database) => database.close()));

it.each([
  { age: -60_000, applied: true },
  { age: 60 * 60_000, applied: false }
])('after a merging join, a restore dated $age ms from it is applied: $applied', ({ age, applied }) => {
  const provider = deviceDatabase(0);
  const restoredAt = new Date(Date.now() + age).toISOString();
  provider.prepare(`INSERT INTO sync_group_restore_events
    (restore_id, group_id, restored_at, source_device_identity_key, applied_at, created_at)
    VALUES ('restore-1', 'group-1', ?, ?, ?, ?)`).run(restoredAt, identities[0]!.identity_key, restoredAt, restoredAt);
  const fromProvider = loadDesktopSyncGroupMemberState();

  const joining = deviceDatabase(1);
  const adoption = { groupId: 'group-1', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
    providerDeviceId: identities[0]!.identity_key, providerDeviceName: '0', providerPlatform: 'desktop' };
  for (const statement of syncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
    discardedNodeIds: [], conflictTitles: { root: 'Conflicts', kept: 'Group deleted', discarded: 'Local deleted', restored: 'Trash differs' } })) joining.prepare(statement.sql).run(...statement.params as unknown[]);
  const result = applyDesktopSyncGroupMemberState(fromProvider, identities[0]!.identity_key);

  expect(result.state.restore).toMatchObject({ applied, event: { restore_id: 'restore-1' } });
  expect(result.normalSyncReady).toBe(applied);
});

function deviceDatabase(localIndex: number) {
  const database = new Database(':memory:');
  databases.push(database);
  initializeDatabaseSchema(database);
  connection.current = { driver: createBetterSqlite3Driver(database) };
  createDesktopSyncGroup({
    device: identities[localIndex]!, deviceName: String(localIndex), platform: 'desktop',
    workgroupKey: Buffer.alloc(32, 4).toString('base64url')
  });
  registerSyncGroupDevice({ device: identities[1 - localIndex]!, deviceName: String(1 - localIndex), platform: 'desktop' });
  return database;
}
