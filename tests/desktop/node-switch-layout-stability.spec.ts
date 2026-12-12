import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const lines = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => `Line ${from + index} of the layout stability document.`).join('\n');
const diagram = ['```mermaid', 'flowchart TD', ...Array.from({ length: 9 }, (_, index) => `  N${index} --> N${index + 1}`), '```'].join('\n');

async function seed(page: Page) {
  await page.evaluate(async nodes => {
    await globalThis.window?.__folioleWorkspaceDebug?.seedNodes?.(nodes);
    await globalThis.window?.__folioleWorkspaceDebug?.openNode?.('playwright-layout-a');
  }, [
    { content: `${lines(1, 30)}\n\n${diagram}\n\n${lines(31, 200)}`, id: 'playwright-layout-a', kind: 'topic' as const, title: 'Playwright Layout A' },
    { content: 'Short sibling document', id: 'playwright-layout-b', kind: 'topic' as const, title: 'Playwright Layout B' }
  ]);
}

// Records, for every painted frame, the text on the reading line and how far the window itself has moved or grown.
async function record(page: Page) {
  await page.evaluate(() => {
    const frames: { line: string; windowY: number; overflow: number }[] = [];
    Object.assign(globalThis, { __frames: frames });
    const tick = () => {
      const scroller = document.querySelector('.prompt-editor-host .cm-scroller');
      if (scroller) {
        const readingY = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.16 + 6;
        const line = [...scroller.querySelectorAll('.cm-line')].find(element => {
          const box = element.getBoundingClientRect();
          return box.top <= readingY && box.bottom > readingY;
        });
        frames.push({
          line: line?.textContent ?? '',
          windowY: window.scrollY,
          overflow: document.documentElement.scrollHeight - document.documentElement.clientHeight
        });
      }
      if (frames.length < 90) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

const recorded = (page: Page) =>
  page.evaluate(() => (globalThis as unknown as { __frames: { line: string; windowY: number; overflow: number }[] }).__frames);

test('reopens a document with a diagram without moving the window or the reading line', async ({ desktopWindow }) => {
  await expectWorkspaceShell(desktopWindow);
  await seed(desktopWindow);
  const nodeA = desktopWindow.getByRole('treeitem', { name: 'Playwright Layout A', exact: true });
  const nodeB = desktopWindow.getByRole('treeitem', { name: 'Playwright Layout B', exact: true });
  const scroller = desktopWindow.locator('.prompt-editor-host .cm-scroller');
  await expect(scroller.locator('.cm-md-mermaid-widget svg').first()).toBeVisible();

  await scroller.hover();
  await desktopWindow.mouse.wheel(0, 1500);
  await desktopWindow.waitForTimeout(1500);
  await nodeB.click();
  await desktopWindow.waitForTimeout(500);
  // A fresh window has drawn no diagram yet, so reopening has to cope with it appearing late.
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await nodeB.click();

  for (const visit of ['first', 'second']) {
    await record(desktopWindow);
    await nodeA.click();
    await desktopWindow.waitForTimeout(2000);
    const frames = await recorded(desktopWindow);
    expect(frames.filter(frame => frame.windowY !== 0 || frame.overflow > 0), `${visit}: window moved or grew`).toEqual([]);
    const seen = [...new Set(frames.map(frame => frame.line).filter(line => line.startsWith('Line ')))];
    if (visit === 'second') expect(seen, 'one reading line from the first painted frame').toHaveLength(1);
    await nodeB.click();
    await desktopWindow.waitForTimeout(500);
  }
});
