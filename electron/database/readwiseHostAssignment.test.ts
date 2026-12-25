// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-readwise-host-tests';
const apiState = vi.hoisted(() => ({
  conflictReasons: [] as string[], mode: 'api' as 'api' | 'off', ready: false
}));

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('../import/readwiseApiConnectionState.js', () => ({
  isStoredReadwiseApiConnectionReady: () => apiState.ready
}));
vi.mock('./readwiseSourceMode.js', () => ({
  ensureReadwiseSourceModeInitialized: () => undefined,
  loadReadwiseSourceModeState: () => ({
    conflictReasons: apiState.conflictReasons,
    mode: apiState.mode
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { upsertDesktopSource } from './desktopSources.js';
import { initializeDatabase } from './migrate.js';
import {
  activateReadwiseOnThisHost,
  canCurrentHostRunReadwise,
  claimReadwiseOutsideGroup,
  loadReadwiseHostAssignment
} from './readwiseHostAssignment.js';
import { saveReadwiseOwnerGuard } from './readwiseOwnerGuard.js';
import { saveJsonSetting } from './settingsStore.js';

let tempRoot = '';

beforeEach(async () => {
  apiState.mode = 'api';
  apiState.conflictReasons = [];
  apiState.ready = false;
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-host-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function expectOwnerSettingSynced() {
  expect(openDatabaseConnection().driver.queryOne<{ sync_dirty: number }>(
    `SELECT s.sync_dirty FROM sync_object_state s
     JOIN setting_records r ON s.object_id = r.scope || ':' || r.platform || ':' || r.form_factor || ':' || r.host_name || ':' || r.key
     WHERE s.object_type = 'setting' AND r.key = 'readwise_active_host'`
  )).toEqual({ sync_dirty: 1 });
}

it('pauses an unassigned workgroup and rejects a switch without a handoff', async () => {
  const currentHost = 'This Mac';
  const driver = openDatabaseConnection().driver;
  driver.execute(
    `INSERT INTO sync_groups (group_id, display_name, workgroup_key, created_at, updated_at)
     VALUES ('group', 'Workgroup', 'workgroup-key', 'now', 'now')`
  );
  driver.execute(
    `INSERT INTO sync_group_local_state
       (singleton_id, group_id, local_device_identity_key, state, updated_at)
     VALUES (1, 'group', 'device-this-mac', 'active', 'now')`
  );
  const devices: Array<[string, string]> = [
    ['device-this-mac', currentHost],
    ['device-office-pc', 'Office PC']
  ];
  for (const [deviceId, hostName] of devices) {
    driver.execute(
      `INSERT INTO sync_group_devices
        (group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
         platform, state, joined_at, left_at, last_seen_at, updated_at)
       VALUES ('group', ?, ?, ?, ?, 'darwin', 'active', 'now', NULL, 'now', 'now')`,
      [deviceId, `${deviceId}-anchor`, `/library/${deviceId}`, hostName]
    );
  }
  expect(loadReadwiseHostAssignment()).toMatchObject({
    hosts: [
      { host_name: 'Office PC', platform: 'darwin' },
      { host_name: currentHost, platform: 'darwin' }
    ],
    is_active: false,
    legacy_unassigned: true,
    activation_blocked_reason: 'connection-unavailable'
  });
  apiState.ready = true;
  expect(loadReadwiseHostAssignment()).toMatchObject({
    is_active: false, activation_blocked_reason: 'group-quiescence-required'
  });
  expect(canCurrentHostRunReadwise()).toBe(false);
  saveJsonSetting('readwise_active_host', { host_name: 'Office PC' });

  expect(loadReadwiseHostAssignment()).toMatchObject({
    active_host_name: null, current_host_name: currentHost, is_active: false,
    legacy_unassigned: true, activation_blocked_reason: 'group-quiescence-required'
  });
  expect(canCurrentHostRunReadwise()).toBe(false);
  expect(() => activateReadwiseOnThisHost()).toThrow('readwise_group-quiescence-required');

  driver.execute("UPDATE sync_group_devices SET state = 'left' WHERE device_identity_key = 'device-office-pc'");
  saveJsonSetting('readwise_active_host', null);
  expect(activateReadwiseOnThisHost()).toMatchObject({
    active_host_name: currentHost, active_device_identity_key: 'device-this-mac',
    current_host_name: currentHost, is_active: true, legacy_unassigned: false
  });
  expectOwnerSettingSynced();
  saveReadwiseOwnerGuard({ epoch: 1, groupId: 'group',
    ownerId: 'device-this-mac', state: 'relinquished', targetId: 'device-office-pc' });
  expect(loadReadwiseHostAssignment()).toMatchObject({
    is_active: false, activation_blocked_reason: 'handoff-in-progress'
  });
  expect(canCurrentHostRunReadwise()).toBe(false);
});

it('does not replace a newer local stop record after an unassigned library rollback', async () => {
  const driver = openDatabaseConnection().driver;
  driver.execute(`INSERT INTO sync_groups (group_id, display_name, workgroup_key, created_at, updated_at)
    VALUES ('group', 'Workgroup', 'workgroup-key', 'now', 'now')`);
  driver.execute(`INSERT INTO sync_group_local_state
    (singleton_id, group_id, local_device_identity_key, state, updated_at)
    VALUES (1, 'group', 'device-this-mac', 'active', 'now')`);
  driver.execute(`INSERT INTO sync_group_devices
    (group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
     platform, state, joined_at, left_at, last_seen_at, updated_at)
    VALUES ('group', 'device-this-mac', 'anchor', '/library/mac', 'This Mac',
      'macOS', 'active', 'now', NULL, 'now', 'now')`);
  apiState.ready = true;
  saveReadwiseOwnerGuard({ epoch: 3, groupId: 'group',
    ownerId: 'device-this-mac', state: 'relinquished', targetId: 'other-device' });
  expect(() => activateReadwiseOnThisHost()).toThrow('readwise_guard-history');
  expect(loadReadwiseHostAssignment()).toMatchObject({ is_active: false,
    legacy_unassigned: true, activation_blocked_reason: 'guard-history' });
});

it('runs only through a ready API connection and never from an old export folder', async () => {
  const rootPath = path.join(tempRoot, 'Readwise');
  await fs.mkdir(rootPath, { recursive: true });
  upsertDesktopSource({
    configRef: 'readwise-a', rootPath, sourceType: 'readwise', typeSettings: { keepState: 'enabled' }, updatedAt: 'now'
  });

  expect(canCurrentHostRunReadwise()).toBe(false);
  apiState.ready = true;
  expect(canCurrentHostRunReadwise()).toBe(true);
  apiState.mode = 'off';
  expect(canCurrentHostRunReadwise()).toBe(false);
});

it('fails closed while the stored Readwise settings conflict', () => {
  apiState.conflictReasons = ['api_without_completion'];
  apiState.ready = true;

  expect(canCurrentHostRunReadwise()).toBe(false);
});

it('blocks ordinary API execution while migration is in progress', () => {
  saveJsonSetting('readwise_source_cutover', {
    completedAt: '2026-09-09T00:00:00.000Z',
    completedCandidateCount: 2,
    migratedCount: 1,
    sourceHost: 'This Mac',
    startedAt: '2026-09-09T00:00:00.000Z',
    status: 'migration-in-progress',
    totalCandidateCount: 8,
    unmatchedCount: 0,
    version: 1
  });
  apiState.ready = true;

  expect(canCurrentHostRunReadwise()).toBe(false);
});

it('lets a computer that left its group import again although another member was the import computer', () => {
  saveJsonSetting('readwise_active_host', { device_identity_key: 'former-member', epoch: 3, host_name: 'Former Member' });
  expect(loadReadwiseHostAssignment().is_active).toBe(false);

  expect(claimReadwiseOutsideGroup()).toMatchObject({ active_owner_epoch: 3, is_active: true });
  expect(loadReadwiseHostAssignment().active_host_name).toBe(loadReadwiseHostAssignment().current_host_name);
});
