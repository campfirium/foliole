import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import type { Locator, Page } from '@playwright/test';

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

async function chooseView(page: Page, current: RegExp, next: RegExp) {
  await folderList(page).getByRole('button', { name: current }).click();
  await page.getByRole('menuitem', { name: next }).click();
}

async function switchToCardsWithImage(page: Page) {
  await chooseView(page, /^(View: List sample|视图：列表样例)$/, /^(Cards sample|卡片样例)$/);
  await expect(folderList(page).getByTestId('folder-list-card-row').first()).toBeVisible();
  await chooseView(page, /^(View: Cards sample|视图：卡片样例)$/, /^(Edit view|编辑视图)$/);
  await folderList(page).getByRole('button', { name: /^(Image|图片)/ }).click();
  await page.getByRole('group', { name: /^(Edit view|编辑视图)$/ }).getByRole('button', { name: /^(Save|保存)$/ }).click();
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

test('shows a folder as cards with uniform image slots and keeps the view and position', async ({ desktopWindow: page }, testInfo) => {
  await seedFolder(page);
  await switchToCardsWithImage(page);
  const list = folderList(page);
  for (const nodeId of BOOK_IDS) {
    const image = list.getByTestId(`folder-list-image-${nodeId}`);
    await expect(image).toHaveAttribute('src', /^foliole-asset:/);
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBeGreaterThan(96);
  }
  await expect(list.locator('img')).toHaveCount(BOOK_IDS.length);
  const titleTop = (nodeId: string) => list.getByTestId(`folder-list-title-${nodeId}`)
    .evaluate((element) => element.getBoundingClientRect().top);
  expect(Math.abs(await titleTop(BOOK_IDS[0]!) - await titleTop('cards-topic-58'))).toBeLessThan(2);
  expect(await readHorizontalOverflow(page)).toBe(0);
  await testInfo.attach('cards', { body: await page.screenshot(), contentType: 'image/png' });

  await list.hover();
  await page.mouse.wheel(0, 2400);
  await expect(list.locator('img')).toHaveCount(0);
  const before = await readScroll(page);
  expect(before.id).not.toBeNull();
  await list.getByTestId(before.id!).click();
  await expect.poll(() => page.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId())).not.toBe(FOLDER_ID);
  await page.getByRole('button', { name: /^(Go back|后退)$/ }).click();
  await expect(list).toBeVisible();
  await expect.poll(async () => (await readScroll(page)).id).toBe(before.id);
  await expect.poll(async () => Math.abs((await readScroll(page)).offset - before.offset)).toBeLessThan(2);
  await testInfo.attach('cards-after-returning', { body: await page.screenshot(), contentType: 'image/png' });

  await chooseView(page, /^(View: Cards sample|视图：卡片样例)$/, /^(Edit view|编辑视图)$/);
  await page.getByRole('button', { name: /^(Per row|每行) / }).click();
  await page.getByRole('menuitem', { name: /^(2 across|2 张)$/ }).click();
  await list.hover();
  await page.mouse.wheel(0, -10_000);
  await expect(page.getByRole('group', { name: /^(Edit view|编辑视图)$/ })).toBeInViewport();
  await testInfo.attach('cards-editing', { body: await page.screenshot(), contentType: 'image/png' });
  await page.getByRole('button', { name: /^(Save|保存)$/ }).click();

  await page.reload();
  await openFolder(page);
  await expect(list.getByTestId('folder-list-card-row').first().getByRole('listitem')).toHaveCount(2);
});

async function readFrame(page: Page) {
  return folderList(page).evaluate((element) => {
    const box = (part: string) => element.querySelector(`[data-view-edit="${part}"]`)?.getBoundingClientRect();
    return { bar: box('bar')?.width ?? 0, target: box('target')?.width ?? 0 };
  });
}

async function changePickedAndUndo(page: Page, bar: Locator, shot: (name: string) => Promise<void>) {
  const row = folderList(page).getByRole('row').filter({ hasText: 'Cards topic 58' });
  const isDimmed = async () => (await row.getAttribute('data-node-dimmed')) === 'true';
  expect(await isDimmed()).toBe(false);
  for (const name of [/^(Shelve|搁置)$/, /^(Dismiss|归档)$/]) {
    await bar.getByRole('button', { name: /^(Actions|操作)$/ }).click();
    await page.getByRole('menuitem', { name }).click();
    await expect(bar.getByRole('status')).toContainText('3');
    await expect.poll(isDimmed).toBe(true);
    await shot(`picked-${name.source.includes('Shelve') ? 'shelved' : 'dismissed'}`);
    await bar.getByRole('button', { name: /^(Undo|撤销)$/ }).click();
    await expect.poll(isDimmed).toBe(false);
  }
  await bar.getByRole('button', { name: /^(Actions|操作)$/ }).click();
  await page.getByRole('menuitem', { name: /^(Set priority…|设置优先级…)$/ }).click();
  await page.getByRole('menuitem', { name: 'P1', exact: true }).click();
  await expect(bar.getByRole('status')).toContainText('3');
  await bar.getByRole('button', { name: /^(Undo|撤销)$/ }).click();
  await expect(bar.getByRole('status')).toHaveCount(0);
}

async function verifyPreviewCallout(page: Page, shot: (name: string) => Promise<void>) {
  const callout = page.getByTestId('folder-list-view-callout');
  await expect(callout).toBeVisible();
  await shot('list-with-preview-callout');
  await callout.getByRole('button', { name: /^(Close|关闭)$/ }).click();
  await expect(callout).toHaveCount(0);
}

test('edits every layout in place, filters a table and tidies picked topics via right-click and header Actions', async ({ desktopWindow: page }, testInfo) => {
  const shot = async (name: string) => testInfo.attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  await seedFolder(page);
  const list = folderList(page);
  await expect(list.getByRole('checkbox')).toHaveCount(0);
  await verifyPreviewCallout(page, shot);
  await shot('list');
  expect(await readHorizontalOverflow(page)).toBe(0);
  await chooseView(page, /^(View: List sample|视图：列表样例)$/, /^(Edit view|编辑视图)$/);
  await shot('list-editing');
  const listFrame = await readFrame(page);
  expect(Math.abs(listFrame.bar - listFrame.target)).toBeLessThan(40);

  const settings = page.getByRole('group', { name: /^(Edit view|编辑视图)$/ });
  const chooseLayout = async (name: RegExp) => {
    await settings.getByRole('button', { name: /^(Layout|布局) / }).click();
    await page.getByRole('menuitem', { name }).click();
  };
  await chooseLayout(/^(Cards|卡片)$/);
  await shot('cards-template');
  const cardsFrame = await readFrame(page);
  expect(cardsFrame.target).toBeLessThan(cardsFrame.bar / 2);

  await chooseLayout(/^(Table|表格)$/);
  await shot('table-editing');
  expect(await readHorizontalOverflow(page)).toBe(0);
  await settings.getByRole('button', { name: /^(Save|保存)$/ }).click();

  await expect(list.getByRole('table')).toBeVisible();
  await shot('table');
  expect(await readHorizontalOverflow(page)).toBe(0);
  await list.getByRole('button', { name: /^(Filter Title|筛选 标题)$/ }).click();
  await shot('table-filter');
  await page.getByRole('textbox', { name: /^(Contains…|包含…)$/ }).fill('topic 5');
  await page.keyboard.press('Escape');
  await expect(list.getByTestId('folder-list-count')).toHaveText('11 / 60');

  const row59 = list.getByTestId('folder-list-cell-dateSaved-cards-topic-59');
  const row57 = list.getByTestId('folder-list-cell-dateSaved-cards-topic-57');
  await row59.click({ button: 'right' });
  const ctx = page.getByTestId('folder-list-context-menu');
  await expect(ctx).toBeVisible();
  await shot('table-context-menu');
  await ctx.getByRole('menuitem', { name: /^(Select all|全选)$/ }).click();
  const selectAllBar = list.getByRole('toolbar', { name: /^(Select several|多选)$/ });
  await expect(selectAllBar).toContainText('11');
  await selectAllBar.getByRole('button', { name: /^(Clear|全部清除)$/ }).click();
  await expect(selectAllBar).toHaveCount(0);

  await row59.click();
  await row57.click({ modifiers: ['Shift'] });
  const bar = list.getByRole('toolbar', { name: /^(Select several|多选)$/ });
  await expect(bar).toContainText('3');
  await shot('table-picking');
  await changePickedAndUndo(page, bar, shot);

  await bar.getByRole('button', { name: /^(Actions|操作)$/ }).click();
  await page.getByRole('menuitem', { name: /^(Delete|移入废纸篓)$/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^(Delete|移入废纸篓)$/ }).click();
  await expect(list.getByTestId('folder-list-count')).toHaveText('8 / 57');
  await shot('picked-deleted');
  await list.getByRole('button', { name: /^(Undo|撤销)$/ }).click();
  await expect(list.getByTestId('folder-list-count')).toHaveText('11 / 60');
});
