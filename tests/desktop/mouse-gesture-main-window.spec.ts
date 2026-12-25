import type { Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';
import { importWorkingSetPdf, openWorkingSetPdf, writeWorkingSetPdf } from './pdf-working-set-fixture';

const FIRST = 'playwright-gesture-first';
const SECOND = 'playwright-gesture-second';
const STEP = 90;
const MOVES = { down: [0, STEP], left: [-STEP, 0], right: [STEP, 0], up: [0, -STEP] } as const;

async function openTopics(page: Page) {
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => Boolean(window.__folioleWorkspaceDebug));
  await page.evaluate(async ([first, second]) => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([
      { content: 'First topic', id: first!, kind: 'topic', title: 'Gesture First' },
      { content: 'Second topic', id: second!, kind: 'topic', title: 'Gesture Second' }
    ]);
  }, [FIRST, SECOND]);
  await row(page, FIRST).click();
  await expectActive(page, FIRST);
}

function row(page: Page, nodeId: string) {
  return page.locator(`[role="treeitem"][data-node-id="${nodeId}"]`);
}

function expectActive(page: Page, nodeId: string) {
  return expect.poll(() => page.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId?.())).toBe(nodeId);
}

async function gesture(page: Page, start: Locator, directions: Array<keyof typeof MOVES>, beforeRelease?: () => Promise<unknown>) {
  const box = (await start.boundingBox())!;
  let x = box.x + box.width / 2;
  let y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  for (const direction of directions) {
    x += MOVES[direction][0];
    y += MOVES[direction][1];
    await page.mouse.move(x, y, { steps: 5 });
  }
  await beforeRelease?.();
  await page.mouse.up({ button: 'right' });
}

test('runs a gesture started on the sidebar and keeps its normal right-click menu', async ({ desktopWindow: page }, testInfo) => {
  await openTopics(page);
  await row(page, SECOND).click();
  await expectActive(page, SECOND);
  const menu = page.getByRole('menu');

  await gesture(page, row(page, SECOND), ['left'], () =>
    page.screenshot({ path: testInfo.outputPath('sidebar-gesture-trail.png') }));
  await expectActive(page, FIRST);
  await expect(menu).toBeHidden();

  await row(page, SECOND).click({ button: 'right' });
  await expect(menu).toHaveCount(1);
  await expect(menu).toBeVisible();
  await expectActive(page, FIRST);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

test('runs back, scroll to bottom and scroll to top gestures over a PDF', async ({ desktopApp, desktopWindow: page }, testInfo) => {
  const file = testInfo.outputPath('gesture.pdf');
  await writeWorkingSetPdf(file);
  await openTopics(page);
  const pdfId = await importWorkingSetPdf(desktopApp, page, file);
  await openWorkingSetPdf(page, pdfId);
  const scroller = page.getByTestId('pdf-scroll-container');
  await expect(page.locator('[data-pdf-page-number="1"] canvas')).toBeInViewport();
  // Automatic fit skips the blank margins of the page it lands on, so each edge is within one screen, not exact.
  const screensFrom = (edge: 'bottom' | 'top') => scroller.evaluate((element, from) => (
    from === 'top' ? element.scrollTop : element.scrollHeight - element.clientHeight - element.scrollTop
  ) / element.clientHeight, edge);

  await gesture(page, scroller, ['left', 'down'], () =>
    page.screenshot({ path: testInfo.outputPath('pdf-gesture-trail.png') }));
  await expect(page.locator('[data-pdf-page-number="40"] canvas')).toBeInViewport();
  await expect.poll(() => screensFrom('bottom')).toBeLessThan(1);

  await gesture(page, scroller, ['left', 'up']);
  await expect(page.locator('[data-pdf-page-number="1"] canvas')).toBeInViewport();
  await expect.poll(() => screensFrom('top')).toBeLessThan(1);

  await gesture(page, scroller, ['left']);
  await expect(page.getByTestId('pdf-document-surface')).toBeHidden();
  await expect(page.getByRole('menu')).toBeHidden();
});
