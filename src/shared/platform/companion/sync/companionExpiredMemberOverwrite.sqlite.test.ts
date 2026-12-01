// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createBetterSqliteDbPort } from '../../../../../electron/database/betterSqliteDbPort';
import { bootstrapCompanionDatabase } from '../../../../../lib/core/database/companionDatabaseLifecycle';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { loadSyncGroupCoverage, mergeIncomingSyncGroupCoverage } from '../../../../../lib/core/sync/syncGroupCoverageStore';
import { loadSyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import { coverCompletedSyncGroupRound } from '../../../../../lib/platform/syncGroupCoverageContract';
import { syncWireDeviceId } from '../../../../../lib/platform/syncWireDeviceId';

const host = vi.hoisted(() => ({ db: null as unknown as DbPort, discover: vi.fn() }));
vi.mock('../runtime/iosCompanionDatabaseBootstrap', () => ({
  getIosCompanionDatabaseOwner: () => ({
    read: <T>(task: (db: DbPort) => T) => task(host.db),
    runWriter: <T>(task: (db: DbPort) => T) => task(host.db)
  })
}));
vi.mock('../../companionWorkspaceDiscovery', () => ({ discoverCompanionDesktops: host.discover }));

import { beginCompanionExpiredMemberOverwrite, loadCompanionSyncGroupMemberExpired } from './companionExpiredMemberOverwrite';

let sqlite: Database.Database;
let root: string;
const found = (id: string) => ({ discovery: { provider_device_id: syncWireDeviceId(id) }, endpointUrl: `http://${id}` });

beforeEach(async () => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'foliole-expired-member-'));
  sqlite = new Database(path.join(root, 'phone.db'));
  host.db = createBetterSqliteDbPort(sqlite);
  await bootstrapCompanionDatabase(host.db, { allowCreate: true, expectedHostName: 'phone', now: '2026-01-01T00:00:00.000Z' });
  await host.db.run(`INSERT INTO sync_groups VALUES ('group-1', 'Group', 'key', 'now', 'now')`);
  await host.db.run(`INSERT INTO sync_group_local_state VALUES (1, 'group-1', 'phone', 'active', 'now')`);
  for (const [id, platform] of [['phone', 'ios-capacitor'], ['other-phone', 'android-capacitor'], ['mac', 'darwin']] as const) {
    await host.db.run(`INSERT INTO sync_group_devices
      (group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
       platform, state, joined_at, updated_at)
      VALUES ('group-1', ?, ?, '/library', ?, ?, 'active', '2026-01-01T00:00:00.000Z', 'now')`,
    [id, id, id, platform]);
  }
  host.discover.mockResolvedValue([found('other-phone'), found('mac')]);
});
afterEach(() => {
  sqlite.close();
  fs.rmSync(root, { recursive: true, force: true });
});

async function completeRound(holder: string, origin: string, at: string) {
  await mergeIncomingSyncGroupCoverage(host.db, 'group-1',
    coverCompletedSyncGroupRound(await loadSyncGroupCoverage(host.db, 'group-1'), holder, origin, at));
}

it('lets an expired phone take the library of a current computer', async () => {
  await completeRound('mac', 'other-phone', '2026-06-01T00:00:00.000Z');
  expect(await loadCompanionSyncGroupMemberExpired('group-1')).toBe(true);
  await beginCompanionExpiredMemberOverwrite('http://last');
  expect(await loadSyncGroupLocalAdoption(host.db)).toMatchObject({ providerDeviceId: 'mac', endpointUrl: 'http://mac' });
});

it('keeps the library when no current device is reachable', async () => {
  await completeRound('mac', 'other-phone', '2026-06-01T00:00:00.000Z');
  host.discover.mockResolvedValue([]);
  await expect(beginCompanionExpiredMemberOverwrite('http://last')).rejects.toThrow('sync_group_current_peer_unavailable');
  expect(await loadSyncGroupLocalAdoption(host.db)).toBeNull();
});

it('refuses to overwrite a phone that is still current', async () => {
  expect(await loadCompanionSyncGroupMemberExpired('group-1')).toBe(false);
  await expect(beginCompanionExpiredMemberOverwrite('http://last')).rejects.toThrow('sync_group_member_not_expired');
});
