import fs from 'node:fs';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { resetSeededDailyFlow } from './dailyFlowFixture.test-support';
import { expect, test, type DesktopSession } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const FOLDER_ID = 'playwright-review-anchor-folder';
const SOURCE_ID = 'playwright-review-anchor-source';
const CHILD_ID = 'playwright-review-anchor-child';
const LONG_FOLDER_ID = 'playwright-reading-flow-folder';
const LONG_TOPIC_PREFIX = 'playwright-reading-flow-topic-';
const SCREENSHOT_PATH = path.resolve('.tmp/artifacts/review-topic-anchor-stability.png');

async function seedReviewAnchorWorkspace(page: Page) {
  await page.evaluate(async ({ childId, folderId, sourceId }) => {
    const api = globalThis.window?.__folioleWorkspaceDebug;
    if (!api) {
      throw new Error('missing workspace debug bridge');
    }
    await api.seedNodes([
      {
        content: '',
        id: folderId,
        kind: 'folder',
        title: 'Review Anchor Folder'
      },
      {
        content: 'Focused source topic body.',
        id: sourceId,
        kind: 'topic',
        parentNodeId: folderId,
        title: 'Review Anchor Source Topic'
      },
      {
        content: 'Review child body.',
        id: childId,
        kind: 'topic',
        parentNodeId: sourceId,
        title: 'Review Anchor Child Topic'
      }
    ], { persist: true });
    await api.openNode(sourceId);
  }, { childId: CHILD_ID, folderId: FOLDER_ID, sourceId: SOURCE_ID });
}

async function collectTopicAnchor(page: Page) {
  return page.evaluate((sourceId) => {
    const scrollContainer = document.querySelector<HTMLElement>('.workspace-region-main-topic .app-scrollbar');
    const sourceRow = document.querySelector<HTMLElement>(`[role="treeitem"][data-node-id="${sourceId}"]`);
    return {
      scrollTop: scrollContainer?.scrollTop ?? null,
      sourceTop: sourceRow?.getBoundingClientRect().top ?? null
    };
  }, SOURCE_ID);
}

async function enterFlow(page: Page) {
  await page.evaluate(() => {
    const button = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((candidate) =>
      /^(Enter Flow|进入 Flow)$/.test(candidate.getAttribute('aria-label') ?? '')
    );
    button?.click();
  });
  await expect(page.getByRole('group', { name: 'Flow toolbar' })).toBeVisible();
}

test('opening Flow keeps the topic column top anchor stable', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  await seedReviewAnchorWorkspace(desktopWindow);
  await expect(desktopWindow.getByRole('treeitem', { name: 'Review Anchor Source Topic' })).toBeVisible();

  const before = await collectTopicAnchor(desktopWindow);
  expect(before.scrollTop).toBe(0);
  expect(before.sourceTop).not.toBeNull();

  await enterFlow(desktopWindow);

  const after = await collectTopicAnchor(desktopWindow);
  expect(after.scrollTop).toBe(before.scrollTop);
  expect(after.sourceTop).not.toBeNull();
  expect(Math.abs((after.sourceTop ?? 0) - (before.sourceTop ?? 0))).toBeLessThanOrEqual(1);

  fs.mkdirSync(path.dirname(SCREENSHOT_PATH), { recursive: true });
  await desktopWindow.screenshot({ path: SCREENSHOT_PATH, fullPage: true });
  await testInfo.attach('review-topic-anchor-stability-screenshot', {
    body: await fs.promises.readFile(SCREENSHOT_PATH),
    contentType: 'image/png'
  });
});

async function seedLongFolder(app: DesktopSession['electronApp'], page: Page) {
  await page.evaluate(async ({ folderId, topicPrefix }) => {
    const api = globalThis.window?.__folioleWorkspaceDebug;
    if (!api) {
      throw new Error('missing workspace debug bridge');
    }
    const snapshot = await window.electronAPI.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(snapshot.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await api.deleteNode(node.id);
    }
    await api.seedNodes([
      { content: '', id: folderId, kind: 'folder', title: 'Reading Flow Folder' },
      ...Array.from({ length: 60 }, (_, index) => ({
        content: `Reading flow body ${index + 1}`,
        id: `${topicPrefix}${index}`,
        kind: 'topic' as const,
        parentNodeId: folderId,
        title: `Reading Flow Topic ${String(index + 1).padStart(2, '0')} with a title long enough to wrap`
      }))
    ], { persist: true });
    localStorage.setItem('foliole-app-language', 'en');
  }, { folderId: LONG_FOLDER_ID, topicPrefix: LONG_TOPIC_PREFIX });
  await resetSeededDailyFlow(app);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  await page.evaluate((id) => window.__folioleWorkspaceDebug!.openNode(id), `${LONG_TOPIC_PREFIX}0`);
}

async function collectVisibleTopicIds(page: Page) {
  return page.evaluate(() => {
    const container = document.querySelector<HTMLElement>('.workspace-region-main-topic .app-scrollbar');
    if (!container || container.clientHeight === 0) return [];
    const view = container.getBoundingClientRect();
    return Array.from(container.querySelectorAll<HTMLElement>('[role="treeitem"][data-node-id]'))
      .filter((row) => {
        const rect = row.getBoundingClientRect();
        return rect.height > 0 && rect.bottom > view.top && rect.top < view.bottom;
      })
      .map((row) => row.dataset.nodeId ?? '');
  });
}

const currentFlowNodeId = (page: Page) =>
  page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);

async function toggleReadingMode(page: Page, command: 'Enter' | 'Exit') {
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+P' : 'Control+P');
  const palette = page.getByRole('dialog', { name: 'Command palette' });
  const title = `${command} Immersive Reading`;
  await palette.getByRole('textbox', { name: 'Search commands' }).fill(title);
  await palette.getByRole('button', { name: title, exact: true }).click();
  await expect(palette).toBeHidden();
}

test('leaving reading mode shows the topic Flow moved to while the list was hidden', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await seedLongFolder(desktopApp, page);
  await enterFlow(page);
  await expect.poll(async () => (await collectVisibleTopicIds(page)).length).toBeGreaterThan(5);
  const visibleBefore = await collectVisibleTopicIds(page);
  const list = page.locator('[data-workspace-side-column="list"]');

  await toggleReadingMode(page, 'Enter');
  await expect(list).toBeHidden();
  let current = await currentFlowNodeId(page);
  for (let step = 0; step < 50; step += 1) {
    if (current?.startsWith(LONG_TOPIC_PREFIX) && !visibleBefore.includes(current)) break;
    const previous = current;
    await page.getByRole('button', { name: /^(Read|Soon)$/ }).first().click();
    await expect.poll(() => currentFlowNodeId(page)).not.toBe(previous);
    current = await currentFlowNodeId(page);
  }
  expect(current).toContain(LONG_TOPIC_PREFIX);
  expect(visibleBefore).not.toContain(current);

  await toggleReadingMode(page, 'Exit');
  await expect(list).toBeVisible();
  await expect.poll(() => collectVisibleTopicIds(page)).toContain(current);
  await page.waitForTimeout(500);
  expect(await collectVisibleTopicIds(page)).toContain(current);
});
