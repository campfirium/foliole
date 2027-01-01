import { mkdir } from 'node:fs/promises';
import path from 'node:path';

import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { IMMERSIVE_READING_KEY } from './harness/immersiveReadingShortcut';

const SCREENSHOT_DIR = path.resolve('.tmp/artifacts/T1117-2/active-line');
const TOPIC_ID = 'playwright-active-line-highlight';
const CONTENT = 'First paragraph.\n\nSecond paragraph.\nThird paragraph.';
const LINES = { beforeGap: 0, gap: 17, paragraph: 18, last: 36 };

async function placeCaret(page: Page, offset: number) {
  const placed = await page.evaluate((position) =>
    window.__folioleDebug?.setEditorSelection?.('prompt-editor', position, position) ?? false, offset);
  expect(placed).toBe(true);
  await expect(page.locator('.prompt-editor-host .cm-activeLine')).toHaveCount(1);
}

/** The painted rows in the empty right end of the text column, where only the caret line highlight shows. */
async function measureHighlight(page: Page, name: string) {
  const content = (await page.locator('.prompt-editor-host .cm-content').boundingBox())!;
  const lines = await page.locator('.prompt-editor-host .cm-line').evaluateAll((elements) =>
    elements.map((element) => element.getBoundingClientRect()).map(({ bottom, top }) => ({ bottom, top })));
  const clip = { height: lines.at(-1)!.bottom - lines[0]!.top + 80, width: content.width, x: content.x, y: lines[0]!.top - 40 };
  const png = await page.screenshot({ caret: 'initial', clip, path: path.join(SCREENSHOT_DIR, `${name}.png`) });
  return page.evaluate(async ({ base64, cssHeight }) => {
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const column = context.getImageData(Math.floor(bitmap.width * 0.85), 0, 1, bitmap.height).data;
    let painted = 0;
    for (let row = 0; row < bitmap.height; row += 1) {
      if ([0, 1, 2].some((channel) => column[row * 4 + channel] !== column[channel])) painted += 1;
    }
    return painted * cssHeight / bitmap.height;
  }, { base64: png.toString('base64'), cssHeight: clip.height });
}

test('highlights the caret line at one height on text and on the space between paragraphs', async ({ desktopWindow }) => {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  await desktopWindow.evaluate(async ({ content, id }) => {
    const api = window.__folioleWorkspaceDebug;
    await api?.seedNodes?.([{ content, id, kind: 'topic', title: 'Caret line' }]);
    await api?.openNode?.(id);
  }, { content: CONTENT, id: TOPIC_ID });
  const editor = desktopWindow.locator('.prompt-editor-host');
  await expect(editor).toContainText('Third paragraph.');
  await desktopWindow.keyboard.press(IMMERSIVE_READING_KEY);
  await expect(editor).toHaveAttribute('data-immersive-editing', 'false');
  await desktopWindow.keyboard.press('Enter');
  await expect(editor).toHaveAttribute('data-immersive-editing', 'true');

  for (const spacing of ['0.35em', '0.75em', '1.25em']) {
    await desktopWindow.evaluate((value) =>
      document.documentElement.style.setProperty('--content-panel-paragraph-spacing', value), spacing);
    const metrics = await editor.evaluate((host) => {
      const style = getComputedStyle(host.querySelectorAll('.cm-line')[2]!);
      return { fontSize: Number.parseFloat(style.fontSize), lineHeight: Number.parseFloat(style.lineHeight) };
    });
    // The gap keeps the height the paragraph spacing gives it: one spacing plus a quarter of the text size.
    const gapHeight = await editor.locator('.cm-line').nth(1).evaluate((line) => line.getBoundingClientRect().height);
    expect(gapHeight).toBeCloseTo((Number.parseFloat(spacing) + 0.25) * metrics.fontSize, 0);

    for (const [name, offset] of Object.entries(LINES)) {
      await placeCaret(desktopWindow, offset);
      const height = await measureHighlight(desktopWindow, `${spacing}-${name}`);
      expect.soft(Math.abs(height - metrics.lineHeight), `${name} at ${spacing}: ${height}`).toBeLessThanOrEqual(1.5);
      // The browser draws the caret as tall as the font of the line it is on.
      const caretFontSize = await editor.locator('.cm-activeLine').evaluate((line) => Number.parseFloat(getComputedStyle(line).fontSize));
      expect.soft(caretFontSize, `${name} caret at ${spacing}`).toBeCloseTo(metrics.fontSize, 1);
    }
  }

  // Review editing colors the caret line through its own rule, which shows once the immersive one is off.
  await editor.evaluate((host) => {
    host.setAttribute('data-immersive-editing', 'false');
    host.setAttribute('data-review-caret-line', 'true');
  });
  const lineHeight = await editor.locator('.cm-line').nth(2).evaluate((line) => Number.parseFloat(getComputedStyle(line).lineHeight));
  for (const [name, offset] of Object.entries(LINES)) {
    await placeCaret(desktopWindow, offset);
    const height = await measureHighlight(desktopWindow, `review-${name}`);
    expect.soft(Math.abs(height - lineHeight), `${name} in review: ${height}`).toBeLessThanOrEqual(1.5);
  }
});
