import fs from 'node:fs/promises';
import path from 'node:path';

import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

async function seedIndexedExternalSource(desktopApp: ElectronApplication) {
  return desktopApp.evaluate(async ({ app }, cwd) => {
    const fsApi = process.getBuiltinModule('fs');
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!fsApi || !moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const libraryHome = process.env.FOLIOLE_LIBRARY_HOME;
    if (!libraryHome) throw new Error('missing isolated library home');
    const sourceRoot = pathApi.join(libraryHome, 't135-17-external');
    const documentPath = pathApi.join(sourceRoot, 'topic.md');
    fsApi.mkdirSync(sourceRoot, { recursive: true });
    fsApi.writeFileSync(documentPath, '# T135 External Topic\n\nT135 external live body', 'utf8');
    const require = moduleApi.createRequire(pathApi.join(cwd, 'package.json'));
    const connection = require(pathApi.join(cwd, 'dist/electron/database/connection.js'));
    const folders = require(pathApi.join(cwd, 'dist/electron/database/externalSearchFolders.js'));
    const cache = require(pathApi.join(cwd, 'dist/electron/database/externalSearchCache.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      folders.saveExternalSearchFolders([{
        attachment_mode: 'document_relative_first_then_fixed_root',
        attachment_root_path: null,
        excluded_dirs: [],
        folder_path: sourceRoot,
        id: 't135-17-external'
      }]);
    });
    // The rescan takes the connection once per chunk, so it runs outside the owner like the IPC command.
    await cache.rebuildExternalSearchIndexes('t135-17-external');
    return { documentPath, sourceRoot, userData: app.getPath('userData') };
  }, process.cwd());
}

test('indexes and opens an External document through its Source Location', async ({ desktopApp, desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  const fixture = await seedIndexedExternalSource(desktopApp);
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);

  await desktopWindow.getByRole('treeitem', { name: /t135-17-external/u }).click();
  await desktopWindow.getByRole('treeitem', { name: /T135 External Topic/u }).click();
  await expect(desktopWindow.getByText('T135 external live body', { exact: true })).toBeVisible();

  const screenshotPath = path.join(process.cwd(), '.tmp', 'artifacts', 'desktop-acceptance',
    't135-17-external-index-open-hidden-native.png');
  await fs.mkdir(path.dirname(screenshotPath), { recursive: true });
  await desktopWindow.screenshot({ path: screenshotPath });
  await testInfo.attach('t135-17-external-index-open', { path: screenshotPath, contentType: 'image/png' });
  expect(fixture.documentPath).toBe(path.join(fixture.sourceRoot, 'topic.md'));
});

for (const entry of ['search', 'go-to'] as const) {
  test(`leaves External for the topic opened from ${entry}`, async ({ desktopApp, desktopWindow: page }) => {
    await expectWorkspaceShell(page);
    await seedIndexedExternalSource(desktopApp);
    await page.evaluate(async () => {
      window.localStorage.setItem('foliole-app-language', 'en');
      window.localStorage.setItem('foliole-search-enhancement-prompt-dismissed', 'true');
      await window.__folioleWorkspaceDebug!.seedNodes([
        { content: 'Quartz body reached from External', id: 'quartz-topic', kind: 'topic', title: 'Quartz library topic' }
      ], { persist: true });
    });
    await page.reload();
    await expectWorkspaceShell(page);

    const external = page.getByRole('treeitem', { name: 'External', exact: true });
    await external.click();
    await expect(external).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press(entry === 'search' ? 'Meta+Shift+F' : 'Meta+Shift+P');
    if (entry === 'go-to') {
      const commands = page.getByRole('dialog', { name: 'Command palette' });
      await commands.getByRole('textbox').fill('Go to...');
      await commands.getByRole('button', { name: /^Go to\.\.\./u }).click();
    }
    const dialog = page.getByRole('dialog', { exact: true, name: entry === 'search' ? 'Workspace search' : 'Go to' });
    await dialog.getByRole('textbox').fill('Quartz');
    await dialog.getByRole('button', { name: /Quartz library topic/u }).click();

    await expect(dialog).toBeHidden();
    await expect(external).toHaveAttribute('aria-selected', 'false');
    await expect(page.locator('.prompt-editor-host').getByText('Quartz body reached from External')).toBeVisible();
  });
}
