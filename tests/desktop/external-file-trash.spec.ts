import fs from 'node:fs';
import path from 'node:path';

import type { ElectronApplication, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

/** Connects a folder of three articles; the system trash is replaced by a folder inside the isolated library. */
async function seedArticles(desktopApp: ElectronApplication) {
  return desktopApp.evaluate(async ({ shell }, cwd) => {
    const fsApi = process.getBuiltinModule('fs');
    const pathApi = process.getBuiltinModule('path');
    const libraryHome = process.env.FOLIOLE_LIBRARY_HOME;
    if (!libraryHome) throw new Error('missing isolated library home');
    const root = pathApi.join(libraryHome, 't1138-articles');
    const trash = pathApi.join(libraryHome, 't1138-trash');
    fsApi.mkdirSync(root, { recursive: true });
    fsApi.mkdirSync(trash, { recursive: true });
    for (const name of ['alpha', 'beta', 'gamma']) {
      fsApi.writeFileSync(pathApi.join(root, `${name}.md`), `# ${name} article\n\n${name} body text`, 'utf8');
    }
    shell.trashItem = async (filePath: string) => {
      fsApi.renameSync(filePath, pathApi.join(trash, pathApi.basename(filePath)));
    };
    const require = process.getBuiltinModule('module').createRequire(pathApi.join(cwd, 'package.json'));
    const connection = require(pathApi.join(cwd, 'dist/electron/database/connection.js'));
    const folders = require(pathApi.join(cwd, 'dist/electron/database/externalSearchFolders.js'));
    const cache = require(pathApi.join(cwd, 'dist/electron/database/externalSearchCache.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      folders.saveExternalSearchFolders([{ attachment_mode: 'document_relative_first_then_fixed_root',
        attachment_root_path: null, excluded_dirs: [], folder_path: root, id: 't1138-articles' }]);
    });
    await cache.rebuildExternalSearchIndexes('t1138-articles');
    return { root, trash };
  }, process.cwd());
}

async function confirmTrash(page: Page, fileName: string) {
  const dialog = page.getByRole('dialog', { name: `Move “${fileName}” to the system trash?` });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('clears unwanted files of an external folder one after another', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  const { root, trash } = await seedArticles(desktopApp);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  const folder = page.getByRole('treeitem', { name: /t1138-articles/u });
  await expect(folder).toContainText('3');
  await folder.click();
  const list = page.getByRole('tree', { name: 'External folder contents' });
  const rows = list.getByRole('treeitem');
  await expect(rows).toHaveCount(3);

  const first = rows.first();
  const firstName = (await first.innerText()).trim().split(' ')[0]!;
  await first.click();
  await expect(page.getByText(`${firstName} body text`, { exact: true })).toBeVisible();

  await first.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move original file to system trash…' }).click();
  await (await confirmTrash(page, `${firstName}.md`)).getByRole('button', { name: 'Cancel' }).click();
  expect(fs.existsSync(path.join(root, `${firstName}.md`))).toBe(true);

  await first.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move original file to system trash…' }).click();
  const dialog = await confirmTrash(page, `${firstName}.md`);
  const shots = path.join(process.cwd(), '.tmp', 'artifacts', 'T1138');
  await page.screenshot({ path: path.join(shots, 'confirm.png') });
  await dialog.getByRole('button', { name: 'Move to system trash' }).click();
  await expect(rows).toHaveCount(2);
  await expect(folder).toContainText('2');
  expect(fs.readdirSync(trash)).toEqual([`${firstName}.md`]);

  const nextName = (await rows.first().innerText()).trim().split(' ')[0]!;
  await expect(page.getByText(`${nextName} body text`, { exact: true })).toBeVisible();
  await expect(rows.first()).toBeFocused();
  await page.screenshot({ path: path.join(shots, 'next.png') });

  await page.keyboard.press('Delete');
  await (await confirmTrash(page, `${nextName}.md`)).getByRole('button', { name: 'Move to system trash' }).click();
  await expect(rows).toHaveCount(1);
  expect(fs.readdirSync(root)).toHaveLength(1);
});
