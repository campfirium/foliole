// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../../../../electron/database/betterSqliteDbPort';
import { bootstrapCompanionDatabase } from '../../../../../lib/core/database/companionDatabaseLifecycle';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { beginSyncGroupLocalAdoption, loadSyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import type { CompanionSyncGroupDataRequest } from '../../../../../lib/platform/companionSyncGroupDataContract';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId';

const native = vi.hoisted(() => ({
  listener: null as null | ((request: CompanionSyncGroupDataRequest) => void),
  resolve: vi.fn(), read: vi.fn(), adopt: vi.fn(), exchange: vi.fn(), discover: vi.fn()
}));
vi.mock('../../companionWorkspaceRuntimeRepository', () => ({ FolioleCompanionSync: {
  addListener: async (_name: string, listener: (request: CompanionSyncGroupDataRequest) => void) => {
    await Promise.resolve();
    native.listener = listener;
    return { remove: async () => undefined };
  },
  resolveSyncGroupDataRequest: native.resolve
} }));
vi.mock('../runtime/iosCompanionDatabaseBootstrap', () => ({
  getIosCompanionDatabaseOwner: () => ({ read: native.read, runWriter: native.read })
}));
vi.mock('../../companionWorkspaceDiscovery', () => ({ discoverCompanionDesktops: native.discover }));
vi.mock('../network/companionSyncGroupMemberState', () => ({
  exchangeCompanionSyncGroupMemberState: native.exchange
}));
vi.mock('./syncGroupIdentityCompanionResult', () => ({
  syncCompanionIdentityObjects: native.adopt
}));

import { completeCompanionSyncGroupAdoption } from './completeCompanionSyncGroupAdoption';

const databases: Database.Database[] = [];
const roots: string[] = [];
afterEach(() => {
  databases.splice(0).forEach(db => db.close());
  roots.splice(0).forEach(root => fs.rmSync(root, { recursive: true, force: true }));
});

it('answers native credential requests during first adoption before a provider has started', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-first-adoption-'));
  roots.push(root);
  const database = new Database(path.join(root, 'fri.db'));
  databases.push(database);
  const db = createBetterSqliteDbPort(database);
  await bootstrapCompanionDatabase(db, {
    allowCreate: true, expectedHostName: 'Fri', now: '2026-10-09T00:00:00Z'
  });
  await db.run(`INSERT INTO sync_groups VALUES ('group-1', 'Group', 'key', 'now', 'now')`);
  await db.run(`INSERT INTO sync_group_local_state VALUES (1, 'group-1', 'fri', 'active', 'now')`);
  await db.run(`INSERT INTO sync_group_devices
    (group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
     platform, state, joined_at, updated_at)
    VALUES ('group-1', 'fri', 'anchor', '/library', 'Fri', 'ios-capacitor', 'active', 'now', 'now')`);
  await beginSyncGroupLocalAdoption(db, {
    endpointUrl: 'http://mac:38641', groupId: 'group-1', libraryEpoch: 'adoption',
    providerDeviceId: 'mac', providerDeviceName: 'Mac', providerPlatform: 'macOS'
  });
  native.read.mockImplementation((task: (port: DbPort) => Promise<unknown>) => task(db));
  native.exchange.mockResolvedValue({
    localExited: false, peerRemoved: false, normalSyncReady: true, peerLibraryEpoch: 'mac-epoch'
  });
  native.adopt.mockImplementation(() => nativeCredentialRequest());

  await expect(completeCompanionSyncGroupAdoption()).resolves.toBeUndefined();
  expect(native.resolve).toHaveBeenCalledWith({
    request_id: 'native-credential', result: { device_id: 'fri', workgroup_key: 'key' }
  });
});

function nativeCredentialRequest() {
  return new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('sync_group_data_request_timed_out')), 1_000);
    native.resolve.mockImplementation((response: { error?: string }) => {
      clearTimeout(timeout);
      if (response.error) reject(new Error(response.error)); else resolve();
    });
    native.listener?.({ operation: 'load_current_credential', request_id: 'native-credential',
      payload: { group_id: 'group-1' } });
  });
}

it('finds a providing phone again after it came back on another address', async () => {
  native.read.mockResolvedValue({
    endpointUrl: 'http://iphone:50000', groupId: 'group-1', libraryEpoch: 'adoption',
    providerDeviceId: 'iphone', providerDeviceName: 'iPhone', providerPlatform: 'ios-capacitor'
  });
  native.discover.mockResolvedValue([
    { endpointUrl: 'http://other:1', discovery: { provider_device_id: syncWireDeviceId('other') } },
    { endpointUrl: 'http://iphone:50001', discovery: { provider_device_id: syncWireDeviceId('iphone') } }
  ]);
  native.exchange.mockResolvedValue({
    localExited: false, peerRemoved: false, normalSyncReady: true, peerLibraryEpoch: 'iphone-epoch'
  });
  native.adopt.mockResolvedValue(undefined);

  await completeCompanionSyncGroupAdoption();

  expect(native.exchange).toHaveBeenLastCalledWith(expect.objectContaining({ endpointUrl: 'http://iphone:50001' }));
  expect(native.adopt).toHaveBeenLastCalledWith('http://iphone:50001', expect.anything());
});

const memberRow = (id: string, platform: string, state: 'active' | 'left') => ({
  canonical_library_path: `/${id}`, contract_version: 1, device_anchor: id, device_identity_key: id, device_name: id,
  joined_at: '2026-10-01T00:00:00.000Z', last_seen_at: null, left_at: state === 'left' ? '2026-10-10T00:00:00.000Z' : null,
  platform, state, updated_at: '2026-10-10T00:00:00.000Z'
});

/** A phone was joining from `mac`, which no longer answers; `found` are the other members it can reach. */
async function joiningFromAGoneComputer(found: string[], devices: ReturnType<typeof memberRow>[]) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-stand-in-'));
  roots.push(root);
  const database = new Database(path.join(root, 'fri.db'));
  databases.push(database);
  const db = createBetterSqliteDbPort(database);
  await bootstrapCompanionDatabase(db, { allowCreate: true, expectedHostName: 'Fri', now: '2026-10-09T00:00:00Z' });
  await db.run(`INSERT INTO sync_groups VALUES ('group-1', 'Group', 'key', 'now', 'now')`);
  await db.run(`INSERT INTO sync_group_local_state VALUES (1, 'group-1', 'fri', 'active', 'now')`);
  await beginSyncGroupLocalAdoption(db, { endpointUrl: 'http://mac:1', groupId: 'group-1', libraryEpoch: 'adoption',
    providerDeviceId: 'mac', providerDeviceName: 'mac', providerPlatform: 'macOS' });
  native.read.mockReset().mockImplementation((task: (port: DbPort) => Promise<unknown>) => task(db));
  native.discover.mockReset().mockResolvedValue(found.map(id =>
    ({ endpointUrl: `http://${id}:1`, discovery: { provider_device_id: syncWireDeviceId(id) } })));
  native.adopt.mockReset().mockResolvedValue(undefined);
  native.exchange.mockReset().mockImplementation(async ({ endpointUrl }: { endpointUrl: string }) => {
    const id = new URL(endpointUrl).hostname;
    if (id === 'mac') throw new Error('unreachable');
    const adoption = await loadSyncGroupLocalAdoption(db);
    return { localExited: false, peerRemoved: false, normalSyncReady: adoption?.providerDeviceId === id,
      peerLibraryEpoch: `${id}-epoch`, peerState: { devices, group_id: 'group-1', library_epoch: `${id}-epoch`,
        removals: [], restore: null, sender_device_identity_key: id } };
  });
  return () => loadSyncGroupLocalAdoption(db);
}

it('goes on from another computer once it says the provider left', async () => {
  const adoption = await joiningFromAGoneComputer(['windows'],
    [memberRow('mac', 'macOS', 'left'), memberRow('windows', 'Windows', 'active')]);
  await completeCompanionSyncGroupAdoption();
  expect(native.adopt).toHaveBeenCalledWith('http://windows:1', expect.objectContaining({
    framedPeer: expect.objectContaining({ deviceId: 'windows', libraryEpoch: 'windows-epoch' }) }));
  expect(await adoption()).toMatchObject({ providerDeviceId: 'windows', libraryEpoch: 'adoption' });
});

it('keeps waiting for a provider that is only away', async () => {
  const adoption = await joiningFromAGoneComputer(['windows'],
    [memberRow('mac', 'macOS', 'active'), memberRow('windows', 'Windows', 'active')]);
  await expect(completeCompanionSyncGroupAdoption()).rejects.toThrow('unreachable');
  expect(native.adopt).not.toHaveBeenCalled();
  expect(await adoption()).toMatchObject({ providerDeviceId: 'mac' });
});

it.each([['active', 'mac'], ['left', 'android']] as const)(
  'takes a phone only when the group has no computer left: other computer %s', async (windows, provider) => {
    const adoption = await joiningFromAGoneComputer(['android'], [memberRow('mac', 'macOS', 'left'),
      memberRow('windows', 'Windows', windows), memberRow('android', 'android-capacitor', 'active')]);
    await completeCompanionSyncGroupAdoption().catch(() => undefined);
    expect(await adoption()).toMatchObject({ providerDeviceId: provider });
  });
