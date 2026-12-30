import type { Page } from '@playwright/test';

import { launchDesktopSession } from '../../scripts/desktop/playwright-desktop-harness.mjs';

import { expect, normalizeDesktopWindow, test, type DesktopSession } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const SENTENCE = '阅读一条新闻与阅读一篇论文，本来就不应该采用相同的速度，前者只求快速获取事实，后者要求读者理解概念、辨析论证。';
const LAST = '全文到此结束。';

/** Chinese prose with headings and lists, which ends up far taller than CodeMirror estimates before drawing it. */
function article(sections: number) {
  const body = Array.from({ length: sections }, (_, index) =>
    `## 第${index + 1}节 重新学习如何阅读\n\n${SENTENCE.repeat(1 + (index % 3))}\n\n这三个层次并不互相排斥。\n\n1. **先看结构。** ${SENTENCE}\n2. **再看论点。** ${SENTENCE}\n\n> 知识是信息之间逐渐建立起来的关系。`);
  return `${body.join('\n\n')}\n\n${LAST}\n`;
}

async function openArticle(page: Page, sections: number) {
  await page.setViewportSize({ width: 1400, height: 900 });
  await expectWorkspaceShell(page);
  await page.evaluate(async (content) => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([{ content, id: 'drag-end', kind: 'topic', title: 'Drag end' }]);
    await api?.openNode?.('drag-end');
  }, article(sections));
  const scroller = page.locator('.prompt-editor-host .cm-scroller');
  await expect(scroller).toContainText('第1节');
  // Late fonts restart the height estimates; the drag has to begin after that.
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const read = () => scroller.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const bar = (element as HTMLElement).offsetWidth - element.clientWidth;
    return {
      bottom: box.bottom, height: element.scrollHeight,
      left: element.scrollHeight - element.clientHeight - element.scrollTop,
      thumb: box.top + box.height * (element.scrollTop + element.clientHeight / 2) / element.scrollHeight,
      bar, right: box.right, top: element.scrollTop, trackTop: box.top, x: box.right - (bar || 10) / 2 - 1
    };
  });
  return { read, start: await read() };
}

async function dragToBothEnds(page: Page, sections: number) {
  const { read, start } = await openArticle(page, sections);
  await page.mouse.move(start.x, start.thumb);
  await page.mouse.down();
  for (let step = 1; step <= 40; step += 1) {
    await page.mouse.move(start.x, start.thumb + (start.bottom - 2 - start.thumb) * step / 40);
    await page.waitForTimeout(30);
  }
  await expect.poll(async () => (await read()).left).toBeLessThan(2);
  await expect(page.locator('.prompt-editor-host .cm-content')).toContainText(LAST);
  // The document did grow on the way, which is what used to leave the thumb behind.
  expect((await read()).height).toBeGreaterThan(start.height * 1.1);

  await page.mouse.move(start.x, start.trackTop + 2, { steps: 20 });
  await expect.poll(async () => (await read()).top).toBeLessThan(2);
  await page.mouse.up();
  return start;
}

for (const sections of [12, 60]) {
  test(`dragging the scrollbar to the bottom reaches the end of ${sections} sections`, async ({ desktopWindow: page }) => {
    await dragToBothEnds(page, sections);
  });
}

test('a scrollbar that floats over the text reaches both ends too', async ({ browserName }) => {
  void browserName;
  // SKIP: macOS-only floating scrollbar setting | 2026-12-30 | revive: declare an acceptance host for another platform
  test.skip(process.platform !== 'darwin', 'Uses the macOS setting that shows scrollbars only when scrolling.');
  const session = await launchDesktopSession({ extraArgs: ['-AppleShowScrollBars', 'WhenScrolling'] }) as DesktopSession;
  try {
    await normalizeDesktopWindow(session);
    const page = session.firstWindow;
    expect((await dragToBothEnds(page, 60)).bar).toBe(0);
    // Text beside the thumb and the track below it still take the pointer.
    const { start } = await openArticle(page, 60);
    expect(await gripWidth(page, start.right, start.thumb)).toBe(14);
    expect(await gripWidth(page, start.right, start.thumb + 200)).toBe(0);
  } finally {
    await session.close();
  }
});

/** How many pixels at the right edge of the text the drag grip takes on one row. */
function gripWidth(page: Page, right: number, y: number) {
  return page.evaluate(([edge, row]) => Array.from({ length: 40 }, (_, index) => edge - 39.5 + index)
    .filter((x) => document.elementFromPoint(x, row)?.classList.contains('cm-scrollbar-grip')).length, [right, y]);
}

test('the open right sidebar leaves the whole scrollbar to the text', async ({ desktopWindow: page }) => {
  const { start } = await openArticle(page, 12);
  await expect(page.getByRole('separator', { name: /^(Resize inspector sidebar|调整检查器侧栏宽度)$/ })).toBeVisible();
  expect(await gripWidth(page, start.right, start.thumb)).toBe(start.bar);
});

test('the scrollbar stays visible on a coloured page and darkens as the pointer gets to it', async ({ desktopWindow: page }) => {
  const { start } = await openArticle(page, 12);
  /** How much darker than the page the thumb is, 0 to 1. */
  const depth = () => page.locator('.prompt-editor-host .cm-scroller').evaluate((scroller) => {
    const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const light = (color: string) => {
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
      return (red + green + blue) / 765;
    };
    const region = scroller.closest('.workspace-region-main-document')!;
    const thumb = getComputedStyle(scroller).scrollbarColor.replace(/ rgba\(0, 0, 0, 0\)$/, '');
    return light(getComputedStyle(region).backgroundColor) - light(thumb);
  });
  for (const color of ['#ffffff', '#f8f5ea']) {
    await page.evaluate((value) => {
      document.documentElement.style.setProperty('--workspace-region-main-document-bg', value);
    }, color);
    await page.mouse.move(2, 450);
    await expect.poll(depth).toBeCloseTo(0.06, 1);
    expect(await depth()).toBeGreaterThan(0.05);
    await page.mouse.move(start.x - 300, start.thumb);
    await expect.poll(depth).toBeGreaterThan(0.15);
    expect(await depth()).toBeLessThan(0.2);
    await page.mouse.move(start.x, start.thumb);
    await expect.poll(depth).toBeGreaterThan(0.35);
    await page.mouse.down();
    await page.mouse.move(start.x - 200, start.thumb + 60, { steps: 5 });
    expect(await depth()).toBeGreaterThan(0.35);
    await page.mouse.move(start.x, start.thumb, { steps: 5 });
    await page.mouse.up();
  }
});

test('the wheel still scrolls the text while the pointer rests on the scrollbar thumb', async ({ desktopWindow: page }) => {
  const { read, start } = await openArticle(page, 12);
  await page.mouse.move(start.x, start.thumb);
  await page.mouse.wheel(0, 400);
  await expect.poll(async () => (await read()).top).toBeGreaterThan(300);
});

test('the text never jumps under a slow drag while the document grows', async ({ desktopWindow: page }) => {
  const { read, start } = await openArticle(page, 60);
  const perPixel = start.height / (start.bottom - start.trackTop);
  const travel = async (x: number, y: number) => {
    const line = await page.locator('.prompt-editor-host .cm-content').evaluateHandle((content) => {
      const middle = content.closest('.cm-scroller')!.getBoundingClientRect();
      return [...content.querySelectorAll('.cm-line')]
        .find((element) => element.getBoundingClientRect().top > middle.top + middle.height / 3)!;
    });
    const top = await line.evaluate((element) => element.getBoundingClientRect().top);
    await page.mouse.move(x, y);
    await page.waitForTimeout(45);
    const moved = await line.evaluate((element, before) => (
      element.isConnected ? before - element.getBoundingClientRect().top : 0), top);
    await line.dispose();
    return moved;
  };
  await page.mouse.move(start.x, start.thumb);
  await page.mouse.down();
  for (let step = 1; step <= 160; step += 1) {
    expect(Math.abs(await travel(start.x, start.thumb + step))).toBeLessThan(perPixel * 2);
    if (step % 20 === 0) expect(Math.abs(await travel(start.x + (step % 40 ? 2 : 0), start.thumb + step))).toBeLessThan(2);
  }
  // Lines were measured on the way, which is what used to throw the text forward.
  expect((await read()).height).not.toBe(start.height);
  await page.mouse.up();
});
