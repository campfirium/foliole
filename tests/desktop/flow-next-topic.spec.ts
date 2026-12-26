import type { Page } from '@playwright/test';

import { resetSeededDailyFlow } from './dailyFlowFixture.test-support';
import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';
import { expectWorkspaceShell } from './harness/settings';

const current = (page: Page) => page.evaluate(() => window.__folioleWorkspaceDebug!.getReviewSession().currentNodeId);

async function seedBook(page: Page) {
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.evaluate(async () => {
    const debug = window.__folioleWorkspaceDebug!;
    const snapshot = await window.electronAPI.invoke('load_workspace_snapshot', {});
    for (const node of Object.values(snapshot.nodesById)) {
      if (node.kind === 'topic' || node.kind === 'item') await debug.deleteNode(node.id);
    }
    const long = Array.from({ length: 80 }, (_, index) => `Paragraph ${index} of a long section.`).join('\n\n');
    const createdAt = '2026-01-01T00:00:00.000Z';
    await debug.seedNodes([
      { id: 'book', kind: 'folder', title: 'Book', content: '' },
      { id: 'section-1', kind: 'topic', title: 'Section 1', content: 'A short section.', parentNodeId: 'book', createdAt },
      { id: 'section-2', kind: 'topic', title: 'Section 2', content: long, parentNodeId: 'book', createdAt },
      { id: 'section-3', kind: 'topic', title: 'Section 3', content: 'The last section.', parentNodeId: 'book', createdAt },
      { id: 'other', kind: 'topic', title: 'Other article', content: 'Unrelated.', createdAt }
    ], { persist: true });
  });
  await page.locator('[data-node-id="book"]').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: /Enable sequential reading/i }).click();
  await expect.poll(() => page.evaluate(async () => (await window.electronAPI.invoke('load_workspace_snapshot', {}))
    .nodesById['section-2']?.reading?.state)).toBe('locked');
}

test('continues a book from the end of a section and marks where the Queue ends', async ({ desktopApp, desktopWindow: page }) => {
  await expectWorkspaceShell(page);
  await seedBook(page);
  await resetSeededDailyFlow(desktopApp);
  await page.reload();
  await expectWorkspaceShell(page);
  await page.getByRole('button', { name: 'Enter Flow', exact: true }).click();
  await expect.poll(() => current(page)).toBeTruthy();
  if (await current(page) === 'other') await page.getByRole('button', { name: 'Soon', exact: true }).click();
  await expect.poll(() => current(page)).toBe('section-1');

  const read = page.getByRole('button', { name: 'Read & Next Topic', exact: true });
  const dismiss = page.getByRole('button', { name: 'Dismiss & Next Topic', exact: true });
  const inspector = page.getByRole('complementary', { name: 'Inspector' });
  const line = inspector.getByRole('list', { name: 'Flow items' }).getByRole('presentation');
  const sprout = inspector.getByRole('img', { name: 'Queue clear' });
  await expect(read).toBeVisible();
  await expect(dismiss).toBeVisible();
  await expect(sprout).toHaveCount(0);
  await page.keyboard.press(IMMERSIVE_READING_KEY);
  await expect(page.getByRole('group', { name: 'Flow toolbar' })).toHaveAttribute('data-surface', 'overlay');
  await expect(read).toBeVisible();
  await page.keyboard.press(IMMERSIVE_READING_KEY);
  await expect(page.getByRole('group', { name: 'Flow toolbar' })).toHaveAttribute('data-surface', 'panel');

  await read.click();
  await expect.poll(() => current(page)).toBe('section-2');
  await expect(read).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => current(page)).toBe('section-1');
  await expect(read).toBeVisible();
  await read.click();
  await expect.poll(() => current(page)).toBe('section-2');

  await page.evaluate(() => {
    const scroller = [...document.querySelectorAll('.cm-scroller')].find(element => element.scrollHeight > element.clientHeight)!;
    scroller.scrollTop = scroller.scrollHeight;
  });
  await expect(dismiss).toBeVisible();
  await dismiss.click();
  await expect.poll(() => current(page)).toBe('section-3');
  await expect(read).toHaveCount(0);
  await expect.poll(() => page.evaluate(async () => (await window.electronAPI.invoke('load_workspace_snapshot', {}))
    .nodesById['section-2']?.reading?.state)).toBe('dismissed');

  for (let step = 0; step < 4 && await sprout.count() === 0; step += 1) {
    const before = await current(page);
    await page.getByRole('button', { name: 'Soon', exact: true }).click();
    await expect.poll(() => current(page)).not.toBe(before);
  }
  await expect(sprout).toBeVisible();
  await expect(line).toHaveCount(0);
});
