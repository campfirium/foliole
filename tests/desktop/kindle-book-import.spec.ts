import { writeFile } from 'node:fs/promises';

import type { ElectronApplication, Page } from '@playwright/test';

import { clipping } from '../../electron/database/highlightFileImport.testSupport';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const ORIGINAL = 'kindle-original-topic';
const FILE = clipping('Highlight', '10-11', 'The river froze early that year.')
  + clipping('Highlight', '20-21', 'A sentence from another edition.')
  + clipping('Highlight', '5-6', 'Water finds its own way.', 'Rivers (Lee)');

async function choose(app: ElectronApplication, file: string) {
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
  }, file);
}

const readNodes = (page: Page) => page.evaluate(async () => {
  const snapshot = await window.electronAPI!.invoke('load_workspace_snapshot');
  return Object.values(snapshot.nodesById).map(({ id, parentNodeId, title }) => ({ id, parentNodeId, title }));
});

async function importFile(page: Page) {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+P');
  await page.getByRole('dialog', { name: 'Command palette' }).getByRole('button', { exact: true, name: 'Import Files' }).click();
}

test('imports the books of a Kindle file and links one to its original', async ({ desktopApp, desktopWindow: page }, testInfo) => {
  const file = testInfo.outputPath('My Clippings.txt');
  await writeFile(file, FILE);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate(async (id) => {
    await window.__folioleWorkspaceDebug!.seedNodes!([{
      content: 'The river froze early that year.\n\nNobody spoke of the bridge again.\n\n', id, kind: 'topic', title: 'The Long Winter'
    }]);
  }, ORIGINAL);
  await choose(desktopApp, file);

  await importFile(page);
  const list = page.getByRole('dialog', { name: 'Bulk import Kindle highlights' });
  await expect(list.getByRole('checkbox', { name: 'Select all books' })).toBeChecked();
  await expect(list.getByRole('row').nth(1)).toContainText('Rivers');
  await testInfo.attach('book-list', { body: await page.screenshot(), contentType: 'image/png' });
  await list.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByText('Highlights imported: 3. Books: 2.')).toBeVisible();

  await importFile(page);
  await expect(page.getByText('No new highlights to import.')).toBeVisible();

  const kindle = (await readNodes(page)).find(({ title }) => title === 'The Long Winter (Kindle)')!;
  await page.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), kindle.id);
  await page.locator(`[data-node-id="${kindle.id}"]`).first().click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Import Highlights…' })).toHaveCount(0);
  await page.getByRole('menuitem', { name: 'Link Original Book…' }).click();
  const link = page.getByRole('dialog', { name: /^Link original book/ });
  await expect(link.getByRole('radio', { exact: true, name: 'The Long Winter' })).toBeChecked();
  await testInfo.attach('choose-original', { body: await page.screenshot(), contentType: 'image/png' });
  await link.getByRole('button', { name: 'Next' }).click();
  await expect(link.getByText('Matched: 1', { exact: true })).toBeVisible();
  await testInfo.attach('confirm-link', { body: await page.screenshot(), contentType: 'image/png' });
  await link.getByRole('button', { exact: true, name: 'Link' }).click();
  await expect(page.getByText('Original book linked.')).toBeVisible();

  await page.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), ORIGINAL);
  await expect(page.locator('.prompt-editor-host .cm-md-highlight')).toHaveCount(1);
  expect((await readNodes(page)).filter(({ parentNodeId }) => parentNodeId === ORIGINAL)).toHaveLength(2);
});
