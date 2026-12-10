import type { Page } from '@playwright/test';

import { INBOX_NODE_ID } from '../../lib/core/database/specialNodeIds';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

async function movePicker(page: Page) {
  await page.getByRole('button', { name: /^(Command Palette|命令面板)$/ }).click();
  const commands = page.getByRole('dialog', { name: /Command palette|命令面板/ });
  const search = commands.getByRole('textbox');
  const localized = await commands.getByRole('textbox', { name: '搜索命令' }).count();
  await search.fill(localized ? '移动到' : 'move to');
  await commands.getByRole('button', { name: /^(Move to\.\.\.|移动到\.\.\.)$/ }).click();
  return page.getByRole('dialog', { name: /^(Move to|移动到)$/ });
}

test('keeps Inbox open after Move and follows the next topic only after Move & Go', async ({ desktopWindow }, testInfo) => {
  const page = desktopWindow;
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate(async (inboxId) => {
    const debug = window.__folioleWorkspaceDebug!;
    await debug.seedNodes([
      { id: 'move-shelf', kind: 'folder', title: 'Move Shelf', content: '' },
      { id: 'move-shelf-child', kind: 'folder', title: 'Subfolder', parentNodeId: 'move-shelf', content: '' },
      { id: 'move-first', kind: 'topic', title: 'First Topic', parentNodeId: inboxId, content: 'First body' },
      { id: 'move-second', kind: 'topic', title: 'Second Topic', parentNodeId: inboxId, content: 'Second body' },
      { id: 'move-third', kind: 'topic', title: 'Third Topic', parentNodeId: inboxId, content: 'Third body' }
    ]);
  }, INBOX_NODE_ID);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate((inboxId) => window.__folioleWorkspaceDebug!.openNode(inboxId), INBOX_NODE_ID);

  const browseRoot = () => page.evaluate(() => window.__folioleWorkspaceDebug!.getWorkspaceStructureState().browseRootNodeId);
  const topic = (name: string) => page.getByRole('complementary', { name: /Current folder contents|当前文件夹内容/i })
    .getByRole('treeitem', { name, exact: true });
  await topic('First Topic').click();
  const picker = await movePicker(page);
  await expect(picker.getByRole('button', { name: /^(Inbox|收件箱)$/ })).toHaveCount(0);
  const search = picker.getByRole('textbox');
  await search.fill('Move Shelf');
  await expect(picker.getByRole('list').getByRole('button')).toHaveText(['Move Shelf', 'Move Shelf / Subfolder']);
  await testInfo.attach('move-folder-picker', { body: await picker.screenshot(), contentType: 'image/png' });
  await search.press('Enter');
  await expect(picker).toBeHidden();
  await expect.poll(browseRoot).toBe(INBOX_NODE_ID);
  await expect(topic('First Topic')).toHaveCount(0);

  await topic('Second Topic').click();
  const nextPicker = await movePicker(page);
  await expect(nextPicker.getByRole('list').getByRole('button').first()).toHaveText('Move Shelf');
  await nextPicker.getByRole('textbox').press('Shift+Enter');
  await expect(nextPicker).toBeHidden();
  await expect.poll(browseRoot).toBe('move-shelf');
  await expect(topic('Second Topic')).toBeVisible();

  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  const parents = await page.evaluate(() => ['move-first', 'move-second'].map((id) =>
    window.__folioleWorkspaceDebug!.getNode(id)?.parentNodeId));
  expect(parents).toEqual(['move-shelf', 'move-shelf']);
  await page.evaluate((inboxId) => window.__folioleWorkspaceDebug!.openNode(inboxId), INBOX_NODE_ID);
  await topic('Third Topic').click();
  await expect(page.getByText('Third body', { exact: true })).toBeVisible();
  const reloadedPicker = await movePicker(page);
  await expect(reloadedPicker.getByRole('list').getByRole('button').first()).toHaveText('Move Shelf');
});
