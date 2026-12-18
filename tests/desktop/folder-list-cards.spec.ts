import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { loadNodeDocument } from './harness/localDataFileAcceptance';
import { expectWorkspaceShell } from './harness/settings';

const FOLDER_ID = 'cards-folder';
const FOLDER_TITLE = 'Cards acceptance';
const TOPIC_COUNT = 60;
// The list shows the newest first, so these land in the first two rows.
const BOOK_IDS = [59, 57, 54].map((index) => `cards-topic-${index}`);
const COVER = readFileSync('assets/brand/foliole-leaf-tight.png');
const COVER_KEY = `${createHash('sha256').update(COVER).digest('hex')}.png`;

function folderList(page: Page) {
  return page.getByRole('region', { name: /^(Folder list view|文件夹列表视图)$/ });
}

async function openFolder(page: Page) {
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.getByRole('treeitem', { name: FOLDER_TITLE, exact: true }).click();
  await expect(folderList(page).getByTestId('folder-list-count')).toHaveText(String(TOPIC_COUNT));
}

async function seedFolder(page: Page) {
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate(async ({ bookIds, bytesBase64, count, folderId, folderTitle, storageKey }) => {
    const debug = window.__folioleWorkspaceDebug;
    if (!debug?.importClipboardImageAttachment) throw new Error('Fixture bridge unavailable');
    const body = 'An opening paragraph long enough to fill several lines of a narrow card. '.repeat(6);
    const topic = (index: number) => {
      const id = `cards-topic-${index}`;
      const cover = bookIds.includes(id) ? `![Cover](asset://${storageKey})\n\n` : '';
      return {
        id, kind: 'topic' as const, parentNodeId: folderId,
        title: `Cards topic ${index}`, content: `# Cards topic ${index}\n\n${cover}${body}`
      };
    };
    await debug.seedNodes([{ id: folderId, kind: 'folder', title: folderTitle, content: '' }, topic(0)], { persist: true });
    const imported = await debug.importClipboardImageAttachment({
      bytesBase64, mimeType: 'image/png', nodeId: 'cards-topic-0', originalName: 'cover.png'
    });
    if (!imported) throw new Error('Cover import failed');
    await debug.seedNodes(Array.from({ length: count - 1 }, (_, index) => topic(index + 1)), { persist: true });
  }, { bookIds: BOOK_IDS, bytesBase64: COVER.toString('base64'), count: TOPIC_COUNT, folderId: FOLDER_ID, folderTitle: FOLDER_TITLE, storageKey: COVER_KEY });
  for (const nodeId of BOOK_IDS) {
    await expect.poll(async () => (await loadNodeDocument(page, nodeId))?.content).toContain(COVER_KEY);
  }
  await page.reload();
  await openFolder(page);
}

async function chooseCards(page: Page) {
  await folderList(page).getByRole('button', { name: /^(View: List|视图：列表)$/ }).click();
  await page.getByRole('menuitem', { name: /^(Cards|卡片)$/ }).click();
  await expect(folderList(page).getByTestId('folder-list-card-row').first()).toBeVisible();
}

async function readHorizontalOverflow(page: Page) {
  return folderList(page).evaluate((element) => {
    let overflow = 0;
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      if (['auto', 'scroll'].includes(getComputedStyle(parent).overflowX)) {
        overflow = Math.max(overflow, parent.scrollWidth - parent.clientWidth);
      }
    }
    return overflow;
  });
}

async function readScroll(page: Page) {
  return folderList(page).evaluate((element) => {
    let scroll = element.parentElement;
    while (scroll && !['auto', 'scroll'].includes(getComputedStyle(scroll).overflowY)) scroll = scroll.parentElement;
    if (!scroll) throw new Error('Folder scroll surface unavailable');
    const top = scroll.getBoundingClientRect().top;
    const title = [...element.querySelectorAll('[data-testid^="folder-list-title-"]')]
      .find((entry) => entry.getBoundingClientRect().top >= top + 40);
    return { id: title?.getAttribute('data-testid') ?? null, offset: title ? title.getBoundingClientRect().top - top : 0 };
  });
}

test('shows a folder as cards with its images and keeps the view and position', async ({ desktopWindow: page }, testInfo) => {
  await seedFolder(page);
  await chooseCards(page);
  const list = folderList(page);
  for (const nodeId of BOOK_IDS) {
    const image = list.getByTestId(`folder-list-image-${nodeId}`);
    await expect(image).toHaveAttribute('src', /^foliole-asset:/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(96);
  }
  await expect(list.locator('li img')).toHaveCount(BOOK_IDS.length);
  const excerptHeight = (nodeId: string) => list.getByTestId(`folder-list-excerpt-${nodeId}`)
    .evaluate((element) => element.getBoundingClientRect().height);
  expect(await excerptHeight(BOOK_IDS[0]!)).toBe(3 * 21);
  expect(await excerptHeight('cards-topic-58')).toBe(8 * 21);
  expect(await readHorizontalOverflow(page)).toBe(0);
  await testInfo.attach('cards', { body: await page.screenshot(), contentType: 'image/png' });

  await list.hover();
  await page.mouse.wheel(0, 2400);
  await expect(list.locator('li img')).toHaveCount(0);
  const before = await readScroll(page);
  expect(before.id).not.toBeNull();
  await list.getByTestId(before.id!).click();
  await expect.poll(() => page.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId())).not.toBe(FOLDER_ID);
  await page.getByRole('button', { name: /^(Go back|后退)$/ }).click();
  await expect(list).toBeVisible();
  await expect.poll(async () => (await readScroll(page)).id).toBe(before.id);
  await expect.poll(async () => Math.abs((await readScroll(page)).offset - before.offset)).toBeLessThan(2);
  await testInfo.attach('cards-after-returning', { body: await page.screenshot(), contentType: 'image/png' });

  await list.getByRole('button', { name: /^(View: Cards|视图：卡片)$/ }).click();
  await page.getByRole('menuitem', { name: /^(Edit view|编辑视图)$/ }).click();
  await page.getByRole('button', { name: /^(Per row|每行) / }).click();
  await page.getByRole('menuitem', { name: /^(3 across|3 张)$/ }).click();
  await list.hover();
  await page.mouse.wheel(0, -10_000);
  await expect(page.getByRole('group', { name: /^(Edit view|编辑视图)$/ })).toBeInViewport();
  await testInfo.attach('cards-editing', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: /^(Save|保存)$/ }).click();

  await page.reload();
  await openFolder(page);
  await expect(list.getByTestId('folder-list-card-row').first().getByRole('button')).toHaveCount(3);
});
