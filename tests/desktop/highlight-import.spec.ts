import { writeFile } from 'node:fs/promises';

import type { ElectronApplication, Page } from '@playwright/test';

import { clipping } from '../../electron/database/highlightFileImport.testSupport';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const TOPIC = 'highlight-import-topic';
const EDITOR = '.prompt-editor-host .cm-content';
const FILE = clipping('Highlight', '10-11', 'The river froze early that year.')
  + clipping('Highlight', '50-51', 'By March the river was moving.')
  + clipping('Highlight', '20-21', 'A sentence from another edition.')
  + clipping('Note', '11', 'Cold')
  + clipping('Highlight', '5-6', 'Something else', 'Rivers (Lee)');

async function choose(app: ElectronApplication, file: string) {
  await app.evaluate(({ dialog }, selected) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
  }, file);
}

const excerpts = (page: Page) => page.evaluate(async (topic) => {
  const snapshot = await window.electronAPI!.invoke('load_workspace_snapshot');
  return Object.values(snapshot.nodesById).filter((node) => node.parentNodeId === topic).length;
}, TOPIC);

async function reopen(page: Page) {
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), TOPIC);
}

test('imports Kindle highlights into a topic, keeps them after reopening and adds only new ones later', async ({
  desktopApp, desktopWindow: page
}, testInfo) => {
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
    await window.__folioleWorkspaceDebug!.openNode(id);
  }, TOPIC);
  await choose(desktopApp, file);

  // Typed right before the import: it has to be found too.
  await page.locator(EDITOR).click();
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await page.keyboard.type('By March the river was moving.');
  await page.locator(`[data-node-id="${TOPIC}"]`).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Import Highlights…' }).click();

  const dialog = page.getByRole('dialog', { name: /^Import highlights/ });
  await expect(dialog.getByText('New highlights: 3')).toBeVisible();
  await expect(dialog.getByRole('radio', { name: /The Long Winter/ })).toBeChecked();
  await expect(dialog.getByText('2 found in the text, 1 not found')).toBeVisible();
  expect(await excerpts(page)).toBe(0);
  await dialog.getByRole('button', { name: 'Import 3' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Highlights imported: 3. Not found in the text: 1.')).toBeVisible();
  await expect(page.locator('.prompt-editor-host .cm-md-highlight')).toHaveCount(2);

  await reopen(page);
  await expect(page.locator('.prompt-editor-host .cm-md-highlight')).toHaveCount(2);
  await expect(page.locator(EDITOR)).toContainText('By March the river was moving.');
  expect(await excerpts(page)).toBe(3);

  await writeFile(file, FILE + clipping('Highlight', '40-41', 'Nobody spoke of the bridge again.'));
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+P');
  await page.getByRole('dialog', { name: 'Command palette' }).getByRole('button', { exact: true, name: 'Import Highlights…' }).click();
  await expect(dialog.getByText('3 already imported, left as they are')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 1' }).click();
  await expect(page.locator('.prompt-editor-host .cm-md-highlight')).toHaveCount(3);
  expect(await excerpts(page)).toBe(4);
});

test('places Kindle highlights in the chapters of a book', async ({ desktopApp, desktopWindow: page }, testInfo) => {
  const file = testInfo.outputPath('My Clippings.txt');
  await writeFile(file, FILE);
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate(async (id) => {
    await window.__folioleWorkspaceDebug!.seedNodes!([
      { content: '# The Long Winter', id, kind: 'topic', title: 'The Long Winter' },
      { content: 'The river froze early that year.', id: 'chapter-one', kind: 'topic', parentNodeId: id, title: 'Ice' },
      { content: 'By March the river was moving.', id: 'chapter-two', kind: 'topic', parentNodeId: id, title: 'Thaw' }
    ]);
    await window.__folioleWorkspaceDebug!.openNode(id);
  }, TOPIC);
  await choose(desktopApp, file);
  await page.locator(`[data-node-id="${TOPIC}"]`).first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Import Highlights…' }).click();
  const dialog = page.getByRole('dialog', { name: /^Import highlights/ });
  await expect(dialog.getByText('2 found in the text, 1 not found')).toBeVisible();
  await dialog.getByRole('button', { name: 'Import 3' }).click();
  await expect(dialog).toBeHidden();

  await reopen(page);
  expect(await excerpts(page)).toBe(3);
  for (const [chapter, text] of [['chapter-one', 'The river froze early that year.'], ['chapter-two', 'By March the river was moving.']] as const) {
    await page.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), chapter);
    await expect(page.locator('.prompt-editor-host .cm-md-highlight')).toHaveText([text]);
  }
});
