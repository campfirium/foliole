import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import { getGuidedSampleRootTitles } from '../../lib/core/guidedSample/guidedSampleContent';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';
import { waitForStartupGuidedSample } from './harness/startupGuidedSample';

const SCREENSHOT_PATH = path.resolve('.tmp/artifacts/review-queue-empty-dialog-hidden.png');
const MODE_UNAVAILABLE_SCREENSHOT_PATH = path.resolve('.tmp/artifacts/review-mode-unavailable-hidden.png');
const MODE_UNAVAILABLE_HOVER_SCREENSHOT_PATH = path.resolve('.tmp/artifacts/review-mode-unavailable-hover-hidden.png');

// Flow is built from the stored library, so "nothing available" means the sample really is in Trash.
async function trashGuidedSample(desktopWindow: import('@playwright/test').Page) {
  const trashed = await desktopWindow.evaluate(async (rootTitles) => {
    const api = window.__folioleWorkspaceDebug!;
    const root = api.listNodes().find((node) => rootTitles.includes(node.title));
    return root ? api.deleteNode(root.id) : false;
  }, [...getGuidedSampleRootTitles()]);
  expect(trashed).toBe(true);
}

async function exitFlowIfActive(desktopWindow: import('@playwright/test').Page) {
  const exitFlow = desktopWindow.getByRole('button', { name: /^(Exit Flow|退出 Flow)$/ });
  if (await exitFlow.isVisible().catch(() => false)) {
    await exitFlow.click();
    await expect(exitFlow).toBeHidden();
  }
}

test('clicking the empty review queue action opens a workspace notice', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await waitForStartupGuidedSample(desktopWindow);
  await exitFlowIfActive(desktopWindow);
  await trashGuidedSample(desktopWindow);

  await desktopWindow.waitForFunction(() => {
    const reviewAction = Array.from(document.querySelectorAll('button')).find((button) =>
      /^(Nothing in Flow|Flow 暂无内容|Enter Flow|进入 Flow)$/.test(button.getAttribute('aria-label') ?? '')
    );
    reviewAction?.click();
    return Boolean(reviewAction);
  });

  const notice = desktopWindow.getByTestId('review-queue-empty-notice');
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('All clear for now.');
  await expect(desktopWindow.getByRole('dialog', { name: /^All clear for now\.$/ })).toHaveCount(0);
  await expect(desktopWindow.getByText(/Flow has an unavailable topic|Flow 中有不可用主题/)).toHaveCount(0);
  await mkdir(path.dirname(SCREENSHOT_PATH), { recursive: true });
  await desktopWindow.screenshot({ path: SCREENSHOT_PATH });
});

test('an unavailable mode stays out of the active Flow session', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await waitForStartupGuidedSample(desktopWindow);
  await exitFlowIfActive(desktopWindow);

  await desktopWindow.getByRole('button', { name: /^(Enter Flow|进入 Flow)$/ }).click();
  await expect(desktopWindow.getByRole('group', { name: 'Flow toolbar' })).toBeVisible();
  await expect(desktopWindow.getByRole('button', { name: /^(Read|阅读)$/ })).toBeVisible();

  await desktopWindow.getByRole('button', { name: /^(Change session mode|更改会话模式)$/ }).click();
  await desktopWindow.getByRole('menuitem', { name: /Reading only|仅阅读/ }).click();
  const readingOnlyMode = desktopWindow.getByRole('button', { name: /Reading only|仅阅读/ });
  await expect(readingOnlyMode).toBeVisible();
  await readingOnlyMode.click();
  await desktopWindow.getByRole('menuitem', { name: /Review and reading|复习和阅读/ }).click();
  await expect(desktopWindow.getByRole('button', { name: /^(Change session mode|更改会话模式)$/ })).toBeVisible();

  await desktopWindow.getByRole('button', { name: /^(Change session mode|更改会话模式)$/ }).click();
  const reviewFirst = desktopWindow.getByRole('menuitem', { name: /Review first|优先复习/ });
  await expect(reviewFirst).toHaveAttribute('data-unavailable', 'true');
  const reviewFirstLabel = reviewFirst.locator('[data-mode-label="true"]');
  const restingColor = await reviewFirstLabel.evaluate((element) => getComputedStyle(element).color);
  await reviewFirst.hover();
  await expect.poll(() => reviewFirstLabel.evaluate((element) => getComputedStyle(element).color)).toBe(restingColor);
  await mkdir(path.dirname(MODE_UNAVAILABLE_HOVER_SCREENSHOT_PATH), { recursive: true });
  await desktopWindow.screenshot({ path: MODE_UNAVAILABLE_HOVER_SCREENSHOT_PATH });
  const currentNodeId = () => desktopWindow.evaluate(() =>
    globalThis.window.__folioleWorkspaceDebug?.getReviewSession?.().currentNodeId ?? null
  );
  const readingNodeId = await currentNodeId();
  expect(readingNodeId).toBeTruthy();
  await reviewFirst.click();

  await expect(desktopWindow.getByText(/Nothing is available to review in Flow|Flow 中没有可复习内容/)).toBeVisible();
  await expect(desktopWindow.getByRole('button', { name: /^(Read|阅读)$/ })).toBeVisible();
  await expect(desktopWindow.getByRole('button', { name: /^(Continue|继续)$/ })).toHaveCount(0);
  await expect(desktopWindow.getByRole('button', { name: /^(Change session mode|更改会话模式)$/ })).toBeVisible();
  expect(await currentNodeId()).toBe(readingNodeId);
  await mkdir(path.dirname(MODE_UNAVAILABLE_SCREENSHOT_PATH), { recursive: true });
  await desktopWindow.screenshot({ path: MODE_UNAVAILABLE_SCREENSHOT_PATH });
});
