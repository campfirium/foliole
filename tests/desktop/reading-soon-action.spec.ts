import type { Page, TestInfo } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

async function collectReviewState(page: Page) {
  return page.evaluate(() => {
    const activeNodeId = globalThis.window?.__folioleWorkspaceDebug?.getActiveNodeId?.() ?? null;
    const activeNode = activeNodeId ? globalThis.window?.__folioleWorkspaceDebug?.getNode?.(activeNodeId) : null;
    const reviewSession = globalThis.window?.__folioleWorkspaceDebug?.getReviewSession?.() ?? null;
    const toolbarText = document.querySelector('[aria-label="Reading review actions"], [aria-label="阅读复习操作"]')?.textContent ?? '';
    return {
      activeNodeId,
      activeReading: activeNode?.reading ?? null,
      activeTitle: activeNode?.title ?? null,
      reviewSession,
      toolbarText
    };
  });
}

async function attachScreenshot(page: Page, testInfo: TestInfo, name: string) {
  await testInfo.attach(name, {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png'
  });
}

function reviewActionsToolbar(page: Page) {
  return page.locator('[aria-label="Reading review actions"], [aria-label="阅读复习操作"]');
}

async function enterFlowIfNeeded(page: Page) {
  const enterFlow = page.getByRole('button', { name: /^(Enter Flow|进入 Flow)$/ });
  const exitFlow = page.getByRole('button', { name: /^(Exit Flow|退出 Flow)$/ });
  if (await enterFlow.isVisible().catch(() => false)) {
    await enterFlow.click();
  } else {
    await expect(exitFlow).toBeVisible();
  }
}

async function pushCurrentTopicSoon(page: Page, testInfo: TestInfo) {
  const before = await collectReviewState(page);
  await testInfo.attach('reading-soon-before', {
    body: JSON.stringify(before, null, 2),
    contentType: 'application/json'
  });

  await page.getByRole('button', { name: 'Soon', exact: true }).click();
  await expect.poll(async () => (await collectReviewState(page)).activeNodeId).not.toBe(before.activeNodeId);

  const after = await collectReviewState(page);
  await testInfo.attach('reading-soon-after', {
    body: JSON.stringify(after, null, 2),
    contentType: 'application/json'
  });
  expect(after.activeNodeId).not.toBe(before.activeNodeId);
  expect(after.reviewSession?.readTopicCount).toBe((before.reviewSession?.readTopicCount ?? 0) + 1);
  expect(await page.evaluate(id => window.__folioleWorkspaceDebug!.getNode(id!)!.reading, before.activeNodeId))
    .toEqual(before.activeReading);
  expect(after.toolbarText).toContain('Soon');
  return before.activeNodeId;
}

async function clickSoonUntilQueueClear(page: Page) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const current = await collectReviewState(page);
    if (await page.getByRole('button', { name: 'Queue clear' }).isVisible()) {
      break;
    }
    const activeBeforeSoon = current.activeNodeId;
    await page.getByRole('button', { name: 'Soon', exact: true }).click();
    await expect.poll(async () => (await collectReviewState(page)).activeNodeId).not.toBe(activeBeforeSoon);
  }
}

async function assertQueueClearStage(page: Page, testInfo: TestInfo) {
  const queueClear = await collectReviewState(page);
  await testInfo.attach('reading-soon-queue-clear', {
    body: JSON.stringify(queueClear, null, 2),
    contentType: 'application/json'
  });
  expect(queueClear.reviewSession?.currentNodeId).toBeTruthy();
  await expect(page.getByRole('button', { name: 'Queue clear' })).toBeVisible();
  await expect(page.getByTestId('app-runtime-notice')).toHaveCount(0);
  await attachScreenshot(page, testInfo, 'reading-soon-queue-clear-screenshot');
}

async function readUntilAllClear(page: Page) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const state = await collectReviewState(page);
    const currentNodeId = state.reviewSession?.currentNodeId;
    if (!currentNodeId) {
      break;
    }
    await page.getByRole('button', { name: 'Read', exact: true }).click();
    await expect.poll(async () => (await collectReviewState(page)).reviewSession?.currentNodeId).not.toBe(currentNodeId);
  }
}

async function assertAllClearNotice(page: Page, testInfo: TestInfo) {
  const allClearNotice = page.getByTestId('review-queue-empty-notice');
  await expect(allClearNotice).toContainText('All clear for now.');
  await expect(reviewActionsToolbar(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^(Exit Flow|退出 Flow)$/ })).toBeVisible();
  await attachScreenshot(page, testInfo, 'reading-soon-all-clear-screenshot');
}

test('clicking Soon advances the guided reading review action in the desktop runtime', async ({ desktopWindow }, testInfo) => {
  await expectWorkspaceShell(desktopWindow);
  await enterFlowIfNeeded(desktopWindow);
  await expect(desktopWindow.getByRole('button', { name: 'Read', exact: true })).toBeVisible();
  const firstTopic = (await collectReviewState(desktopWindow)).activeNodeId;
  await desktopWindow.getByRole('button', { name: 'Read', exact: true }).click();
  // Soon is already on screen for the first topic, so wait for Flow to move on before reading its state.
  await expect.poll(async () => (await collectReviewState(desktopWindow)).activeNodeId).not.toBe(firstTopic);
  await expect(desktopWindow.getByRole('button', { name: 'Soon', exact: true })).toBeVisible();

  const deferredTopic = await pushCurrentTopicSoon(desktopWindow, testInfo);
  await clickSoonUntilQueueClear(desktopWindow);
  await assertQueueClearStage(desktopWindow, testInfo);
  expect((await collectReviewState(desktopWindow)).reviewSession?.currentNodeId).toBe(deferredTopic);
  await readUntilAllClear(desktopWindow);
  await assertAllClearNotice(desktopWindow, testInfo);

  const allClearNotice = desktopWindow.getByTestId('review-queue-empty-notice');
  await expect(allClearNotice).toBeHidden();
  const exitFlow = desktopWindow.getByRole('button', { name: /^(Exit Flow|退出 Flow)$/ });
  await exitFlow.click();
  await expect(exitFlow).toBeHidden();
  await desktopWindow.getByRole('button', { name: /^(Nothing in Flow|Flow 暂无内容|Enter Flow|进入 Flow)$/ }).click();
  await expect(allClearNotice).toContainText('All clear for now.');
  await expect(reviewActionsToolbar(desktopWindow)).toHaveCount(0);
});
