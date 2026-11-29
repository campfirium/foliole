import Database from 'better-sqlite3';
import { expect } from 'vitest';

import { initializeDatabaseSchema } from '../../lib/core/database/migrations.js';
import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { applyDesktopSyncGroupMemberState, loadDesktopSyncGroupMemberState } from './syncGroupMemberStateStore.js';
import { desktopSyncGroupMergeStatements } from './syncGroupMergeState.js';
import { createDesktopSyncGroup, joinDesktopSyncGroup, leaveDesktopSyncGroupDevice,
  registerSyncGroupDevice } from './syncGroupStore.js';

export const identities = ['1', '2', '3'].map((digit) => createSyncGroupDeviceIdentity({
  device_anchor: `${digit.repeat(8)}-${digit.repeat(4)}-4${digit.repeat(3)}-8${digit.repeat(3)}-${digit.repeat(12)}`,
  group_id: 'group-1', library_path: `/library/${digit}`, path_flavor: 'posix'
}));
export const [PROVIDER, JOINER, THIRD] = [0, 1, 2] as const;
export const workgroupKey = Buffer.alloc(32, 4).toString('base64url');
export const deviceId = (index: number) => identities[index]!.identity_key;
export const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

/** The connection every desktop store call goes to; each test mocks `connection.js` with its holder. */
let connection: { current: unknown } = { current: null };
export const bindRejoinConnection = (holder: { current: unknown }) => { connection = holder; };
const databases: Database.Database[] = [];
export const closeRejoinDatabases = () => databases.splice(0).forEach((database) => database.close());

export function use(database: Database.Database) {
  connection.current = { driver: createBetterSqlite3Driver(database) };
}

function member(local: number, joinedAt: string) {
  const database = new Database(':memory:');
  databases.push(database);
  initializeDatabaseSchema(database);
  use(database);
  createDesktopSyncGroup({ device: identities[local]!, deviceName: String(local), platform: 'desktop',
    workgroupKey, now: joinedAt });
  for (const index of [0, 1, 2].filter((value) => value !== local)) registerSyncGroupDevice({
    device: identities[index]!, deviceName: String(index), platform: 'desktop', now: joinedAt });
  database.prepare('UPDATE node_version_local_proof_state SET library_epoch = ?').run(`epoch-${local}`);
  rememberEpochs(database, local);
  return database;
}

/** What completed rounds leave behind: each other member's epoch as this one last saw it. */
export function rememberEpochs(database: Database.Database, local: number) {
  for (const peer of [0, 1, 2].filter((value) => value !== local)) database.prepare(`INSERT OR REPLACE INTO
    node_version_device_revisions (group_id, device_identity_key, library_epoch, proof_revision, pack_id, updated_at)
    VALUES ('group-1', ?, ?, 1, 'round', 'now')`).run(deviceId(peer), `epoch-${peer}`);
}

/** Provider, joiner and third device, all in one group since the given time. */
export function group(joinedAt = daysAgo(1)) {
  return [member(PROVIDER, joinedAt), member(JOINER, joinedAt), member(THIRD, joinedAt)] as
    [Database.Database, Database.Database, Database.Database];
}

export function stateOf(database: Database.Database) {
  use(database);
  return loadDesktopSyncGroupMemberState();
}

export function send(from: Database.Database, fromIndex: number, to: Database.Database) {
  const state = stateOf(from);
  use(to);
  return applyDesktopSyncGroupMemberState(state, deviceId(fromIndex));
}

export const joinerState = (database: Database.Database) => database
  .prepare('SELECT state FROM sync_group_devices WHERE device_identity_key = ?').pluck().get(deviceId(JOINER));

/** The departing desktop tells the members it can reach; returns what it told them. */
export function leave(joiner: Database.Database, ...online: Database.Database[]) {
  use(joiner);
  leaveDesktopSyncGroupDevice(deviceId(JOINER));
  const departed = loadDesktopSyncGroupMemberState({ groupId: 'group-1', senderDeviceId: deviceId(JOINER) });
  for (const peer of online) {
    use(peer);
    applyDesktopSyncGroupMemberState(departed, deviceId(JOINER));
  }
  return departed;
}

/** The provider approves, then the joiner commits a merging join. */
export function rejoin(joiner: Database.Database, provider: Database.Database | null, epoch = 'merge-epoch') {
  if (provider) {
    use(provider);
    registerSyncGroupDevice({ device: identities[JOINER]!, deviceName: '1', platform: 'desktop' });
  }
  use(joiner);
  joinDesktopSyncGroup({ device: identities[JOINER]!, deviceName: '1', displayName: 'group',
    platform: 'desktop', workgroupKey });
  const adoption = { groupId: 'group-1', libraryEpoch: epoch, endpointUrl: 'http://provider.local',
    providerDeviceId: deviceId(PROVIDER), providerDeviceName: '0', providerPlatform: 'desktop' };
  for (const statement of desktopSyncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
    discardedNodeIds: [], conflictTitles: { root: 'c', kept: 'k', discarded: 'd', restored: 'r' } })) {
    joiner.prepare(statement.sql).run(...statement.params as unknown[]);
  }
}

/** Both directions are ready and the joiner is an active member on the other side, round after round. */
export function expectAccepted(joiner: Database.Database, other: Database.Database, otherIndex: number) {
  expect(send(joiner, JOINER, other).normalSyncReady).toBe(true);
  expect(send(other, otherIndex, joiner).normalSyncReady).toBe(true);
  expect(joinerState(other)).toBe('active');
  expect(send(joiner, JOINER, other).normalSyncReady).toBe(true);
}
