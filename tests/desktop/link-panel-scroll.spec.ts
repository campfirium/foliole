import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const SENTENCE = 'Reading a linked page beside the note keeps both in view while the thought is still fresh. ';

// A title too long to serve as CodeMirror's sample line; a short one stays drawn and hides the fault.
const TITLE = 'A long read beside the note that links to it';

/** Long paragraphs with short plain ones near the end, whose height differs from a bare line. */
function articleHtml() {
  const long = (from: number, count: number) => Array.from({ length: count }, (_, index) =>
    `<p>${from + index}. ${SENTENCE.repeat(3 + ((from + index) % 5))}</p>`).join('');
  const quotes = Array.from({ length: 6 }, (_, index) => `<blockquote><p>${index}. ${SENTENCE}</p><p>She is silent.</p></blockquote>`).join('');
  return `<title>${TITLE}</title><article><h1>${TITLE}</h1>${long(1, 24)}${quotes}<p>Nothing moved.</p>
    ${long(25, 5)}<p>So it ends.</p><h3>Afterword</h3>${long(30, 4)}</article>`;
}

/** Records, after every frame, how much of the text area holds drawn lines and how tall the document is. */
async function recordFrames(scroller: Locator) {
  await scroller.evaluate((element) => {
    const frames: Array<{ covered: number; scrollHeight: number }> = [];
    Object.assign(window, { __linkPanelFrames: frames });
    const record = () => {
      const area = element.getBoundingClientRect();
      const covered = Array.from(element.querySelectorAll('.cm-content > :not(.cm-gap)')).reduce((sum, line) => {
        const box = line.getBoundingClientRect();
        return sum + Math.max(0, Math.min(box.bottom, area.bottom) - Math.max(box.top, area.top));
      }, 0);
      frames.push({ covered: covered / area.height, scrollHeight: element.scrollHeight });
      requestAnimationFrame(() => setTimeout(record, 0));
    };
    record();
  });
}

async function wheel(page: Page, delta: number, times: number) {
  for (let index = 0; index < times; index += 1) {
    await page.mouse.wheel(0, delta);
    await page.waitForTimeout(16);
  }
}

test('the text of a link preview stays drawn while the wheel scrolls it up and down', async ({ desktopWindow: page }) => {
  const server = createServer((_request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(articleHtml());
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/long`;
  try {
    await page.setViewportSize({ width: 1200, height: 900 });
    await expectWorkspaceShell(page);
    await page.evaluate(async (href) => {
      // The widest spacing the reading settings offer.
      document.documentElement.style.setProperty('--content-panel-line-height', '2');
      document.documentElement.style.setProperty('--content-panel-paragraph-spacing', '1.5em');
      const api = window.__folioleWorkspaceDebug;
      await api?.seedNodes?.([{ content: `# Links\n\n[Long](${href})`, id: 'link-scroll', kind: 'topic', title: 'Links' }]);
      await api?.openNode?.('link-scroll');
    }, url);
    await page.locator(`[data-md-link-url="${url}"]`).click();
    const panel = page.getByRole('dialog').filter({ has: page.locator('webview') });
    await expect(panel.locator('.cm-content')).toContainText(TITLE);
    const box = (await panel.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    // Down once, so every line has been drawn and measured.
    await wheel(page, 300, 60);
    await expect(panel.locator('.cm-content')).toContainText('Afterword');
    await recordFrames(panel.locator('.cm-scroller'));
    await wheel(page, -60, 200);
    await wheel(page, 300, 60);

    const frames = await page.evaluate(() =>
      (window as unknown as { __linkPanelFrames: Array<{ covered: number; scrollHeight: number }> }).__linkPanelFrames);
    const heights = frames.map((frame) => frame.scrollHeight);
    process.stdout.write(`link preview scroll ${JSON.stringify({
      blank: frames.filter((frame) => frame.covered < 0.5).length, frames: frames.length,
      maxHeight: Math.max(...heights), minHeight: Math.min(...heights)
    })}\n`);
    expect(frames.length).toBeGreaterThan(100);
    expect(Math.min(...frames.map((frame) => frame.covered))).toBeGreaterThan(0.5);
    // Lines already measured keep their height, so the document neither shrinks nor grows by a screen.
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(300);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
