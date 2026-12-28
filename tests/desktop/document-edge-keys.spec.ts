import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';
import { expectWorkspaceShell } from './harness/settings';

// Blocks of uneven height, so the heights estimated for undrawn text change while scrolling.
const SENTENCE = 'A sentence with `inline code` that wraps over a few lines once it is repeated. ';
const section = (index: number) => [
  `## Section ${index}`,
  SENTENCE.repeat(1 + (index % 6)),
  `1. **First step**\n\`\`\`js\nconst value = ${index};\n// a comment\n\`\`\`\n2. ${SENTENCE.repeat(1 + (index % 4))}\n   - ${SENTENCE}\n   - ${SENTENCE}`,
  `> ${SENTENCE.repeat(2)}`,
  '---'
].join('\n\n');
const BODY = `Opening paragraph.\n\n${Array.from({ length: 16 }, (_, index) => section(index + 1)).join('\n\n')}\n\nClosing paragraph.`;

async function openTopic(page: Page, id: string) {
  await page.setViewportSize({ width: 1200, height: 720 });
  await expectWorkspaceShell(page);
  await page.evaluate(async ({ content, nodeId }) => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([{ content, id: nodeId, kind: 'topic', title: nodeId }]);
    await api?.openNode?.(nodeId);
  }, { content: BODY, nodeId: id });
  const scroller = page.locator('.prompt-editor-host .cm-scroller');
  await expect(scroller).toContainText('Opening paragraph.');
  return scroller;
}

for (const mode of ['normal', 'immersive'] as const) {
  test(`Home and End reach the edges of the topic after leaving editing in ${mode} mode`, async ({ desktopWindow: page }) => {
    const scroller = await openTopic(page, `edge-keys-${mode}`);
    const position = () => scroller.evaluate((element) => ({
      above: Math.round(element.scrollTop),
      below: Math.round(element.scrollHeight - element.clientHeight - element.scrollTop)
    }));
    if (mode === 'immersive') {
      await page.keyboard.press(IMMERSIVE_READING_KEY);
      await expect(page.locator('[data-workspace-side-column="list"]')).toHaveCount(0);
      await page.waitForTimeout(800);
      await page.keyboard.press('Enter');
    }
    await scroller.locator('.cm-line').filter({ hasText: 'Opening paragraph.' }).click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
    await expect.poll(async () => (await position()).above).toBeGreaterThan(3000);
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => document.activeElement === document.body)).toBe(true);
    await page.waitForTimeout(500);

    for (let round = 0; round < 2; round += 1) {
      await page.keyboard.press('Home');
      await page.waitForTimeout(1500);
      expect((await position()).above).toBe(0);
      await page.keyboard.press('End');
      await page.waitForTimeout(1500);
      expect((await position()).below).toBeLessThanOrEqual(1);
      expect((await position()).above).toBeGreaterThan(3000);
    }
  });
}
