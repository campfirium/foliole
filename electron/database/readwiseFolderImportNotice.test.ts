// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let tempRoot = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(tempRoot, 'cache'),
    app_config_dir: path.join(tempRoot, 'config'),
    app_data_dir: tempRoot,
    app_log_dir: path.join(tempRoot, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { loadCurrentDesktopHost } from './desktopSources.js';
import { loadDesktopDeviceId } from './deviceIdentity.js';
import { initializeDatabase } from './migrate.js';
import { dismissReadwiseFolderImportNotice, shouldShowReadwiseFolderImportNotice } from './readwiseFolderImportNotice.js';
import { seedReadwiseFolderSource } from './readwiseFolderSourceTestSupport.js';
import { loadJsonSetting, saveJsonSetting } from './settingsStore.js';

const MODE = 'readwise_source_mode';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-folder-notice-'));
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

function seedFolderImportLibrary(keepState: 'draft' | 'enabled' = 'enabled') {
  saveJsonSetting(MODE, { mode: 'relay', version: 1 });
  seedReadwiseFolderSource({ highlightPath: '/old/Articles', id: 'articles-local', keepState, kind: 'articles',
    primaryPath: '/old/Full Document Contents/Articles' });
}

function joinGroup() {
  const driver = openDatabaseConnection().driver;
  const localId = loadDesktopDeviceId();
  const hostName = loadCurrentDesktopHost().name;
  driver.execute(`INSERT INTO sync_groups (group_id,display_name,workgroup_key,created_at,updated_at)
    VALUES ('group','Workgroup','key','now','now')`);
  driver.execute(`INSERT INTO sync_group_local_state (singleton_id,group_id,local_device_identity_key,state,updated_at)
    VALUES (1,'group',?,'active','now')`, [localId]);
  for (const [id, name] of [[localId, hostName], ['other-device', 'Other Desktop']] as const) {
    driver.execute(`INSERT INTO sync_group_devices (group_id,device_identity_key,device_anchor,canonical_library_path,
      device_name,platform,state,joined_at,left_at,last_seen_at,updated_at)
      VALUES ('group',?,?,?,?,'macOS','active','now',NULL,'now','now')`, [id, `${id}-anchor`, `/library/${id}`, name]);
  }
  return { hostName, localId };
}

it('appears for someone who imported through the folder, and never again after it is closed', () => {
  seedFolderImportLibrary();
  expect(shouldShowReadwiseFolderImportNotice()).toBe(true);
  dismissReadwiseFolderImportNotice();
  expect(loadJsonSetting(MODE)).toMatchObject({ mode: 'off' });
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
});

it('stays away from a new library and from a folder import that was never enabled', () => {
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
  seedFolderImportLibrary('draft');
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
});

it('appears only on the import computer of a sync group', () => {
  seedFolderImportLibrary();
  const { hostName, localId } = joinGroup();
  saveJsonSetting('readwise_active_host', { device_identity_key: 'other-device', epoch: 0, host_name: 'Other Desktop' });
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
  saveJsonSetting('readwise_active_host', { device_identity_key: localId, epoch: 0, host_name: hostName });
  expect(shouldShowReadwiseFolderImportNotice()).toBe(true);
  saveJsonSetting('readwise_active_host', { host_name: hostName });
  expect(shouldShowReadwiseFolderImportNotice()).toBe(true);
  saveJsonSetting('readwise_active_host', { host_name: 'Other Desktop' });
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
});

it('closes even while an old source mode conflict is recorded', () => {
  seedFolderImportLibrary();
  saveJsonSetting('readwise_source_mode_conflict', { reasons: ['source-mode'], version: 1 });
  expect(() => dismissReadwiseFolderImportNotice()).not.toThrow();
  expect(shouldShowReadwiseFolderImportNotice()).toBe(false);
});

it('does not turn API mode off when it was enabled while the notice was open', () => {
  seedFolderImportLibrary();
  expect(shouldShowReadwiseFolderImportNotice()).toBe(true);
  const enabled = { completion: { batchId: 'batch', completedAt: 'done', sourceHost: 'This Mac', startedAt: 'start' },
    mode: 'api', version: 1 };
  saveJsonSetting(MODE, enabled);
  dismissReadwiseFolderImportNotice();
  expect(loadJsonSetting(MODE)).toEqual(enabled);
});
