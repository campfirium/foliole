import fs from 'node:fs/promises';
import path from 'node:path';

import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

async function seedTwoDeviceWatchedSources(desktopApp: ElectronApplication, samePath = false) {
  await desktopApp.evaluate(async (_, input) => {
    const cwd = input.cwd;
    const cryptoApi = process.getBuiltinModule('crypto');
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!cryptoApi || !moduleApi || !pathApi) throw new Error('Node built-ins unavailable');
    const require = moduleApi.createRequire(pathApi.join(cwd, 'package.json'));
    const connection = require(pathApi.join(cwd, 'dist/electron/database/connection.js'));
    const identity = require(pathApi.join(cwd, 'dist/electron/database/deviceIdentity.js'));
    const bindings = require(pathApi.join(cwd, 'dist/electron/database/watchedFolderBindings.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      const driver = connection.openDatabaseConnection().driver;
      const localId = identity.loadDesktopDeviceId();
      if (!localId) throw new Error('local device identity unavailable');
      const groupId = 'watched-connections-acceptance';
      driver.execute(`INSERT INTO sync_groups
        (group_id, display_name, workgroup_key, created_at, updated_at)
        VALUES (?, 'Workgroup', ?, 'now', 'now')`,
      [groupId, Buffer.alloc(32, 1).toString('base64url')]);
      const addDevice = (deviceId: string, name: string, platform: string, libraryPath: string) => {
        driver.execute(`INSERT INTO sync_group_devices
          (group_id, device_identity_key, device_anchor, canonical_library_path,
           device_name, platform, state, joined_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'active', 'now', 'now')`,
        [groupId, deviceId, `anchor-${deviceId}`, libraryPath, name, platform]);
      };
      addDevice(localId, 'This Mac', 'darwin', '/tmp/foliole-local');
      addDevice('windows-device', 'Office PC', 'win32', 'D:\\Foliole');
      driver.execute(`INSERT INTO sync_group_local_state
        (singleton_id, group_id, local_device_identity_key, state, updated_at)
        VALUES (1, ?, ?, 'active', 'now')`, [groupId, localId]);
      const local = bindings.upsertChangedWatchedFolderSource({
        id: 'draft-import-source-101', actionMode: 'keep', archivePath: '',
        highlightMode: 'merged', highlightPath: '', keepPreview: null,
        keepState: 'enabled', primaryPath: '/Users/test/Local Articles'
      }, '2026-09-25T00:00:00.000Z');
      if (!local) throw new Error('local binding unavailable');
      bindings.disconnectWatchedFolderBinding(local.binding_id);
      driver.execute(`INSERT INTO desktop_sources
        (source_ref, source_type, config_ref, host_name, host_platform, root_path,
         path_flavor, type_settings_json, created_at, updated_at)
        VALUES ('watched:windows-source', 'watched', 'windows-source', 'Office PC',
          'win32', '', 'windows', '{}', 'now', 'now')`);
      driver.execute(`INSERT INTO watched_folder_bindings
        (binding_id, connection_status, action_mode, highlight_mode, primary_path,
         reported_path, created_at, updated_at, source_ref, owner_device_identity_key)
        VALUES ('windows-source', 'needs-folder', 'keep', 'merged', '',
          ?, 'now', 'now', 'watched:windows-source', 'windows-device')`,
      [input.samePath ? '/Users/test/Local Articles' : 'D:\\Research\\Articles']);
    });
  }, { cwd: process.cwd(), samePath });
}

test('shows only other devices above local watched-folder settings', async ({
  desktopApp, desktopWindow
}, testInfo) => {
  await seedTwoDeviceWatchedSources(desktopApp);
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  const dialog = await openSettingsCategory(desktopWindow, 'WatchedFolders');
  const groupList = dialog.getByRole('region', {
    name: /^(Other devices|其他设备)$/
  });
  await expect(groupList.getByRole('group', { name: 'Office PC' })).toBeVisible();
  await expect(groupList.getByText('D:\\Research\\Articles', { exact: true })).toBeVisible();
  await expect(groupList.getByRole('group', { name: 'This Mac' })).toHaveCount(0);
  await expect(groupList.getByText('/Users/test/Local Articles', { exact: true })).toHaveCount(0);
  const screenshot = path.join(process.cwd(), '.tmp/artifacts/desktop-acceptance',
    'watched-workgroup-connections.png');
  await fs.mkdir(path.dirname(screenshot), { recursive: true });
  await dialog.screenshot({ path: screenshot });
  await testInfo.attach('watched-workgroup-connections', { path: screenshot, contentType: 'image/png' });

  await groupList.getByRole('button', { name: /More actions for|更多操作/ }).click();
  await desktopWindow.getByRole('menuitem', { name: /Remove source|移除源/ }).click();
  const removal = desktopWindow.getByRole('dialog', { name: /Remove watched folder|移除监听文件夹/ });
  await expect(removal).toBeVisible();
  const removalScreenshot = path.join(path.dirname(screenshot), 'watched-source-removal.png');
  await removal.screenshot({ path: removalScreenshot });
  await testInfo.attach('watched-source-removal', { path: removalScreenshot, contentType: 'image/png' });
  await removal.getByRole('button', { name: /^(Remove|移除)$/ }).click();
  await expect(removal).toHaveCount(0);
  await expect(groupList).toHaveCount(0);
});

test('shows one conflict dialog and saves the selected source in the native client', async ({
  desktopApp, desktopWindow
}, testInfo) => {
  await seedTwoDeviceWatchedSources(desktopApp, true);
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  const dialog = desktopWindow.getByRole('dialog', { name: /Resolve watched folder conflicts|监听文件夹冲突处理/ });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('/Users/test/Local Articles', { exact: true })).toBeVisible();
  const screenshot = path.join(process.cwd(), '.tmp/artifacts/desktop-acceptance',
    'watched-folder-conflict-before.png');
  await fs.mkdir(path.dirname(screenshot), { recursive: true });
  await dialog.screenshot({ path: screenshot });
  await testInfo.attach('watched-folder-conflict-before', { path: screenshot, contentType: 'image/png' });

  await dialog.getByRole('checkbox').first().check();
  await dialog.getByRole('button', { name: /Save choices|保存选择/ }).click();
  await expect(dialog).toHaveCount(0);
  const overview = await desktopWindow.evaluate(async () =>
    globalThis.window?.electronAPI?.invoke('load_sync_group_overview')) as {
      watched_folder_conflicts: unknown[];
    };
  expect(overview.watched_folder_conflicts).toEqual([]);
});
