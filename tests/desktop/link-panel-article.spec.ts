import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const PARAGRAPH = 'Reading a linked page beside the note keeps both in view while the thought is still fresh. '.repeat(6);

function page(title: string, link: string) {
  return `<title>${title}</title><nav>Site menu</nav><article><h1>${title}</h1><p>${PARAGRAPH}</p>
    <p>The story goes on in <a href="${link}">the next part</a>.</p><p>${PARAGRAPH}</p></article>`;
}

test('a link opens as its article, switches to the web page and falls back to it', async ({ desktopWindow }) => {
  const server = createServer((request, response) => {
    response.setHeader('Content-Type', 'text/html');
    response.end(request.url === '/one' ? page('Part one', '/two')
      : request.url === '/two' ? page('Part two', '/one') : '<title>Tool</title><button>Start</button>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    await expectWorkspaceShell(desktopWindow);
    await desktopWindow.evaluate(async (base) => {
      const api = window.__folioleWorkspaceDebug;
      await api?.seedNodes?.([{ content: `# Links\n\n[One](${base}/one)\n\n[Tool](${base}/tool)`, id: 'article-page', kind: 'topic', title: 'Links' }]);
      await api?.openNode?.('article-page');
    }, origin);
    const panel = desktopWindow.getByRole('dialog').filter({ has: desktopWindow.locator('webview') });
    const text = panel.locator('.cm-content');
    const toggle = panel.getByRole('button', { name: /^(Show web page|显示网页|Show text|显示正文)$/ });

    await desktopWindow.locator(`[data-md-link-url="${origin}/one"]`).click();
    await expect(text).toContainText('Part one');
    await expect(text).not.toContainText('Site menu');
    await mkdir('.tmp/artifacts/link-panel-article', { recursive: true });
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/article.png' });

    // A link in the article opens in the same panel, again as an article.
    await text.locator(`[data-md-link-url="${origin}/two"]`).click();
    await expect(text).toContainText('Part two');
    await expect(panel).toHaveCount(1);

    await toggle.click();
    await expect(text).toHaveCount(0);
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/page.png' });
    await toggle.click();
    await expect(text).toContainText('Part two');

    await text.click({ position: { x: 60, y: 200 } });
    await desktopWindow.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    await desktopWindow.locator(`[data-md-link-url="${origin}/tool"]`).click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('status')).toHaveCount(0);
    await expect(text).toHaveCount(0);
    await expect(toggle).toHaveCount(0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
