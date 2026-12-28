import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const BODY = Array.from({ length: 120 }, (_, index) => `Paragraph ${index} keeps the topic long enough to scroll.`).join('\n\n');
const TOPICS = [
  { id: 'start-plain', content: BODY },
  { id: 'start-heading', content: `# A visible heading\n\n${BODY}` }
];
const SHORTCUTS = process.platform === 'darwin' ? ['Meta+Home', 'Meta+ArrowUp'] : ['Control+Home'];

async function openAtEnd(page: Page, topic: { content: string; id: string }) {
  await page.evaluate(async ({ content, id }) => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([{ content, id, kind: 'topic', title: id }]);
    await api?.openNode?.(id);
  }, topic);
  const scroller = page.locator('.cm-scroller').filter({ hasText: 'Paragraph', visible: true }).first();
  await scroller.locator('.cm-line').filter({ hasText: /^Paragraph 2 / }).click();
  return scroller;
}

for (const topic of TOPICS) {
  for (const shortcut of SHORTCUTS) {
    test(`${shortcut} shows the very top of ${topic.id}, moving or extending the selection`, async ({ desktopWindow: page }) => {
      await page.setViewportSize({ width: 1200, height: 900 });
      await expectWorkspaceShell(page);
      const scroller = await openAtEnd(page, topic);
      const scrollTop = () => scroller.evaluate((element) => element.scrollTop);
      const toEnd = async () => {
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
        await expect.poll(scrollTop).toBeGreaterThan(1000);
      };
      const settle = () => page.waitForTimeout(400);

      await toEnd();
      await page.keyboard.press(shortcut);
      await settle();
      expect(await scrollTop()).toBe(0);

      await toEnd();
      await page.keyboard.press(`Shift+${shortcut}`);
      await settle();
      expect(await scrollTop()).toBe(0);
      expect(await page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(false);
    });
  }
}
