import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import type { ElectronApplication } from '@playwright/test';

import { createDefaultImportManagerSettings } from '../../lib/core/import/importManagerSettings';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

const ARTIFACT_DIR = path.join(process.cwd(), '.tmp/artifacts/desktop-acceptance');
const WATCHED_PATH = path.join(process.cwd(), '.tmp/artifacts/t135-watched-source');

async function seedWorkgroupSourceFacts(desktopApp: ElectronApplication) {
  await desktopApp.evaluate(async ({ app }, cwd) => {
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
      const require = moduleApi.createRequire(pathApi.join(cwd, 'package.json'));
      const connection = require(pathApi.join(cwd, 'dist/electron/database/connection.js'));
      await connection.runWithDatabaseConnectionOwner(() => {
      const driver = connection.openDatabaseConnection().driver;
      const currentHost = 'This Mac';
      driver.execute(`INSERT INTO sync_groups
        (group_id, display_name, workgroup_key, created_at, updated_at)
        VALUES ('t135-group', 'Workgroup', 't135-key', 'now', 'now')`);
      driver.execute(`INSERT INTO sync_group_local_state
        (singleton_id, group_id, local_device_identity_key, state, updated_at)
        VALUES (1, 't135-group', 't135-local', 'active', 'now')`);
      const insertDevice = (identity: string, name: string, platform: string) => driver.execute(
        `INSERT INTO sync_group_devices
          (group_id, device_identity_key, device_anchor, canonical_library_path, device_name,
           platform, state, joined_at, left_at, last_seen_at, updated_at)
         VALUES ('t135-group', ?, ?, ?, ?, ?, 'active', 'now', NULL, 'now', 'now')`,
        [identity, `${identity}-anchor`, `/library/${identity}`, name, platform]
      );
      insertDevice('t135-local', currentHost, 'darwin');
      insertDevice('t135-office', 'Office PC', 'win32');
      insertDevice('t135-macbook', 'MacBook Pro', 'darwin');
      const insertBinding = (ownerIdentity: string, values: string[]) => {
        driver.execute(`INSERT INTO desktop_sources
          (source_ref, source_type, config_ref, host_name, host_platform, root_path,
           path_flavor, type_settings_json, created_at, updated_at)
          VALUES (?, 'watched', ?, ?, ?, ?, ?, '{}', 'now', 'now')`, values);
        driver.execute(`INSERT INTO watched_folder_bindings
          (binding_id, connection_status, action_mode, archive_path, highlight_mode,
           highlight_path, reported_path, created_at, updated_at, source_ref, owner_device_identity_key)
          VALUES (?, 'connected', 'keep', '', 'merged', '', ?, 'now', 'now', ?, ?)`,
        [values[1], values[4], values[0], ownerIdentity]);
      };
      insertBinding('t135-office', ['watched:t135-remote-source', 't135-remote-source', 'Office PC', 'win32',
        'D:\\Research', 'windows']);
      insertBinding('t135-office', ['watched:t135-remote-projects', 't135-remote-projects', 'Office PC', 'win32',
        'D:\\Projects', 'windows']);
      insertBinding('t135-macbook', ['watched:t135-remote-mac', 't135-remote-mac', 'MacBook Pro', 'darwin',
        '/Users/foliole/Documents/Research', 'posix']);
    });
    return app.getPath('userData');
  }, process.cwd());
}

test('keeps watched source connections explicit in desktop settings', async ({
  desktopApp,
  desktopWindow
}, testInfo) => {
  await seedWorkgroupSourceFacts(desktopApp);
  await mkdir(WATCHED_PATH, { recursive: true });
  const settings = createDefaultImportManagerSettings();
  settings.sources[0] = {
    ...settings.sources[0]!,
    id: 't135-watched-source',
    keepState: 'enabled',
    primaryPath: WATCHED_PATH
  };
  await desktopWindow.evaluate(async (nextSettings) => {
    await globalThis.window?.electronAPI?.invoke('save_import_manager_settings', { settings: nextSettings });
  }, settings);
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);

  const importDialog = await openSettingsCategory(desktopWindow, 'WatchedFolders');
  const watchedRegion = importDialog.getByRole('region', {
    name: /^(Other devices|其他设备)$/
  });
  await expect(watchedRegion).toBeVisible();
  const remoteHost = watchedRegion.getByRole('group', { name: 'Office PC' });
  await expect(remoteHost.getByText('Windows', { exact: true })).toBeVisible();
  await expect(remoteHost.getByText('D:\\Research', { exact: true })).toBeVisible();
  await expect(remoteHost.getByText('D:\\Projects', { exact: true })).toBeVisible();
  await expect(remoteHost.getByRole('button', { name: /D:\\Research/ })).toBeVisible();
  const macHost = watchedRegion.getByRole('group', { name: 'MacBook Pro' });
  await expect(macHost.getByText('macOS', { exact: true })).toBeVisible();
  await expect(macHost.getByText('/Users/foliole/Documents/Research', { exact: true })).toBeVisible();
  await expect(watchedRegion.getByRole('group', { name: 'This Mac' })).toHaveCount(0);
  await mkdir(ARTIFACT_DIR, { recursive: true });
  const watchedScreenshot = path.join(ARTIFACT_DIR, 't135-watched-source-connections.png');
  await importDialog.screenshot({ path: watchedScreenshot });
  await testInfo.attach('t135-watched-source-connections', { path: watchedScreenshot, contentType: 'image/png' });
});
