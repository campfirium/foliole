import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

async function seedDocument(page: Page) {
  await page.evaluate(async () => {
    const api = globalThis.window?.__folioleWorkspaceDebug;
    // Headings and marks have different heights in source and live preview, so equal scroll offsets are not enough.
    const content = Array.from({ length: 260 }, (_, index) =>
      `${index % 10 === 0 ? '## ' : ''}Line ${index + 1} keeps **this** document long enough to scroll.`).join('\n\n');
    await api?.seedNodes?.([{ content, id: 'playwright-display-mode', kind: 'topic', title: 'Playwright Display Mode' }]);
    await api?.openNode?.('playwright-display-mode');
  });
}

async function readingLine(page: Page) {
  return page.locator('.prompt-editor-host .cm-scroller').evaluate(scroller => {
    const viewport = scroller.getBoundingClientRect();
    const readingY = viewport.top + viewport.height * 0.15;
    const line = Array.from(scroller.querySelectorAll('.cm-line'))
      .filter(element => /Line \d+/.test(element.textContent ?? ''))
      .findLast(element => element.getBoundingClientRect().top <= readingY + 1);
    return Number(line?.textContent?.match(/Line (\d+)/)?.[1] ?? 0);
  });
}

/** Live preview still shows the marks of the line holding the caret, so one marked line is not source mode. */
async function showsSource(page: Page) {
  return await page.locator('.prompt-editor-host .cm-line', { hasText: '**this**' }).count() > 1;
}

test('stays on the line being read when switching to source mode and back', async ({ desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await seedDocument(page);
  const toggle = process.platform === 'darwin' ? 'Meta+Backslash' : 'Control+Backslash';
  await page.locator('.prompt-editor-host .cm-scroller').hover();
  await page.mouse.wheel(0, 4000);
  await expect.poll(() => readingLine(page)).toBeGreaterThan(40);
  await page.waitForTimeout(1500);
  const line = await readingLine(page);
  expect(await showsSource(page)).toBe(false);

  await page.keyboard.press(toggle);
  await expect.poll(() => showsSource(page)).toBe(true);
  // Delayed restores could still move the page after the first frame.
  await page.waitForTimeout(1500);
  expect(Math.abs(await readingLine(page) - line)).toBeLessThanOrEqual(1);

  await page.keyboard.press(toggle);
  await expect.poll(() => showsSource(page)).toBe(false);
  await page.waitForTimeout(1500);
  expect(Math.abs(await readingLine(page) - line)).toBeLessThanOrEqual(1);
});
