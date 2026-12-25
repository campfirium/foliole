import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';

const ARTIFACT_DIR = path.resolve('.tmp/artifacts/T904/desktop');
const ENABLE = /^(Enable API mode…|启用 API 模式…)$/;
const CONFIRM = /^(Enable and sync|启用并同步)$/;

/** A library an earlier version left behind: folder import enabled, one Topic without a Readwise identity. */
async function seedFolderImportLibrary(app: ElectronApplication, options: { connected?: boolean; offlineMember?: boolean }) {
  await app.evaluate(async (_electron, fixture) => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const load = (file: string) => require(pathApi.join(process.cwd(), 'dist/electron', file));
    const connection = load('database/connection.js');
    await connection.runWithDatabaseConnectionOwner(() => {
      const driver = connection.openDatabaseConnection().driver;
      load('database/desktopSources.js').upsertDesktopSource({
        configRef: 'draft-import-source-1', rootPath: '/gone/readwise', sourceType: 'readwise', updatedAt: 'now',
        typeSettings: { highlightPath: '/gone/readwise', keepState: 'enabled', kind: 'articles' }
      });
      driver.execute(`INSERT INTO nodes (id,parent_id,kind,title,is_title_manual,content,created_at,updated_at)
        VALUES ('old-topic',NULL,'topic','Old Topic',0,'body','now','now')`);
      driver.execute(`INSERT INTO import_sources (source_fingerprint,provider,source_kind,source_name,source_locator,
        first_imported_at,last_imported_at,last_content_fingerprint,latest_node_id,source_ref,source_location)
        VALUES ('old','desktop_text_file','markdown','Old.md','Old.md','now','now','hash','old-topic',
          'readwise:draft-import-source-1','Old.md')`);
      load('database/settingsStore.js').saveJsonSetting('readwise_source_mode', { mode: 'relay', version: 1 });
      if (fixture.connected) {
        const secretRef = 'readwise-api-00000000-0000-4000-8000-000000000904.bin';
        const identity = load('database/readwiseRemoteIdentity.js');
        load('import/readwiseApiSecret.js').writeReadwiseApiSecret(secretRef, 't904-token');
        identity.saveReadwiseConnectionState({ secretRef, state: 'connected', verifiedAt: 'now' },
          identity.createReadwiseRemoteSource('2026-12-25T00:00:00.000Z'), '2026-12-25T00:00:00.000Z');
      }
      if (!fixture.offlineMember) return;
      const localId = load('database/deviceIdentity.js').loadDesktopDeviceId();
      const hostName = load('database/desktopSources.js').loadCurrentDesktopHost().name;
      driver.execute(`INSERT INTO sync_groups (group_id,display_name,workgroup_key,created_at,updated_at)
        VALUES ('t904-group','Workgroup',?,'now','now')`,
      [process.getBuiltinModule('crypto')!.randomBytes(32).toString('base64url')]);
      driver.execute(`INSERT INTO sync_group_local_state (singleton_id,group_id,local_device_identity_key,state,updated_at)
        VALUES (1,'t904-group',?,'active','now')`, [localId]);
      for (const [id, name, platform] of [[localId, hostName, process.platform], ['t904-remote', 'Offline Desktop', 'Windows 11']]) {
        driver.execute(`INSERT INTO sync_group_devices (group_id,device_identity_key,device_anchor,canonical_library_path,
          device_name,platform,state,joined_at,left_at,last_seen_at,updated_at)
          VALUES ('t904-group',?,?,?,?,?,'active','now',NULL,'now','now')`,
        [id, `${id}-anchor`, `/library/${id}`, name, platform]);
      }
      // An earlier version stored the import computer by name only.
      load('database/settingsStore.js').saveJsonSetting('readwise_active_host', { host_name: hostName });
    });
  }, options);
}

async function reloadWithNotice(window: Page) {
  await window.reload();
  await expectWorkspaceShell(window);
  return window.getByRole('dialog', {
    name: /^(Readwise no longer imports through an Obsidian folder|Readwise 不再通过 Obsidian 文件夹导入)$/
  });
}

async function isTakeoverRequested(app: ElectronApplication) {
  return app.evaluate(() => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const load = (file: string) => require(pathApi.join(process.cwd(), 'dist/electron', file));
    return load('database/connection.js').runWithDatabaseConnectionOwner(
      () => load('sync/readwiseHandoffIntent.js').loadReadwiseHandoffIntent('t904-group') !== null);
  });
}

async function chooseApi(window: Page) {
  const dialog = await openSettingsCategory(window, 'ReadwiseReader');
  await dialog.getByRole('radio', { name: /^(API mode|API 模式)$/ }).click();
  await window.getByRole('button', { name: /^(Continue setup|继续设置)$/ }).click();
  return dialog;
}

test('announces the retired folder import once and explains unrecognized Topics before enabling', async ({
  desktopApp, desktopWindow
}) => {
  test.info().annotations.push({ type: 'calibrated-ms', description: String(180_000) });
  await mkdir(ARTIFACT_DIR, { recursive: true });
  await expectWorkspaceShell(desktopWindow);
  await seedFolderImportLibrary(desktopApp, { connected: true });
  let notice = await reloadWithNotice(desktopWindow);
  await expect(notice).toBeVisible();
  await desktopWindow.screenshot({ path: path.join(ARTIFACT_DIR, 'folder-retired-notice.png') });
  await notice.getByRole('button', { name: /^(Open Readwise settings|打开 Readwise 设置)$/ }).click();
  await expect(desktopWindow.getByRole('radio', { name: /^(API mode|API 模式)$/ })).toBeVisible();

  notice = await reloadWithNotice(desktopWindow);
  const dialog = await chooseApi(desktopWindow);
  await expect(notice).toHaveCount(0);
  await dialog.getByRole('button', { name: ENABLE }).click();
  await expect(desktopWindow.getByText(/at least 1 earlier Topics|至少 1 个旧主题/)).toBeVisible();
  await desktopWindow.screenshot({ path: path.join(ARTIFACT_DIR, 'unrecognized-topics.png') });
  await desktopWindow.getByRole('button', { name: /^(Cancel|取消)$/ }).last().click();
  await expect(desktopWindow.getByText(/at least 1 earlier Topics|至少 1 个旧主题/)).toHaveCount(0);
});

test('takes over from the other computer only after the user confirms', async ({ desktopApp, desktopWindow }) => {
  test.info().annotations.push({ type: 'calibrated-ms', description: String(180_000) });
  await mkdir(ARTIFACT_DIR, { recursive: true });
  await expectWorkspaceShell(desktopWindow);
  await seedFolderImportLibrary(desktopApp, { connected: true, offlineMember: true });
  const notice = await reloadWithNotice(desktopWindow);
  await notice.getByRole('button', { name: /^(Got it|知道了)$/ }).click();
  const dialog = await chooseApi(desktopWindow);
  const unrecognized = desktopWindow.getByText(/at least 1 earlier Topics|至少 1 个旧主题/);
  await dialog.getByRole('button', { name: ENABLE }).click();
  await expect(unrecognized).toBeVisible();
  await desktopWindow.screenshot({ path: path.join(ARTIFACT_DIR, 'confirm-before-takeover.png') });
  await desktopWindow.getByRole('button', { name: /^(Cancel|取消)$/ }).last().click();
  await expect(unrecognized).toHaveCount(0);
  await expect(dialog.getByRole('button', { name: ENABLE })).toBeEnabled();
  expect(await isTakeoverRequested(desktopApp)).toBe(false);

  await dialog.getByRole('button', { name: ENABLE }).click();
  await expect(unrecognized).toBeVisible();
  await desktopWindow.getByRole('button', { name: CONFIRM }).click();
  await expect(dialog.getByText(/Waiting for the other computer|正在等待另一台电脑/)).toBeVisible();
  await expect(dialog.getByRole('radio', { name: /^(API mode|API 模式)$/ })).toBeVisible();
  expect(await isTakeoverRequested(desktopApp)).toBe(true);
  await desktopWindow.screenshot({ path: path.join(ARTIFACT_DIR, 'enable-waiting.png') });
});
