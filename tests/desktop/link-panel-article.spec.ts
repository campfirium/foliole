import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const PARAGRAPH = 'Reading a linked page beside the note keeps both in view while the thought is still fresh. '.repeat(6);

function page(title: string, link: string) {
  return `<title>${title}</title><nav>Site menu</nav><article><h1>${title}</h1><p>${PARAGRAPH}</p>
    <p>The story goes on in <a href="${link}">the next part</a>.</p><p>${PARAGRAPH}</p></article>`;
}

async function withLinks(desktopWindow: Page, run: (context: { origin: string; panel: Locator; text: Locator }) => Promise<void>) {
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
      await api?.seedNodes?.([{ content: `# Links\n\n[One](${base}/one)\n\n[Two](${base}/two)\n\n[Tool](${base}/tool)`, id: 'article-page', kind: 'topic', title: 'Links' }]);
      await api?.openNode?.('article-page');
    }, origin);
    const panel = desktopWindow.getByRole('dialog').filter({ has: desktopWindow.locator('webview') });
    const text = panel.locator('.cm-content');
    await run({ origin, panel, text });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

test('a link opens as its article, switches to the web page and falls back to it', async ({ desktopWindow }) => {
  await withLinks(desktopWindow, async ({ origin, panel, text }) => {
    const showPage = panel.getByRole('button', { name: /^(Original View|原始视图)$/ });
    const showText = panel.getByRole('button', { name: /^(Reader View|阅读视图)$/ });

    await desktopWindow.locator(`[data-md-link-url="${origin}/one"]`).click();
    await expect(text).toContainText('Part one');
    await expect(text).not.toContainText('Site menu');
    await mkdir('.tmp/artifacts/link-panel-article', { recursive: true });
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/article.png' });

    // A link in the article opens in the same panel, again as an article.
    await text.locator(`[data-md-link-url="${origin}/two"]`).click();
    await expect(text).toContainText('Part two');
    await expect(panel).toHaveCount(1);

    await showPage.click();
    await expect(text).toHaveCount(0);
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/page.png' });
    await showText.click();
    await expect(text).toContainText('Part two');

    await text.click({ position: { x: 60, y: 200 } });
    await desktopWindow.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);

    await desktopWindow.locator(`[data-md-link-url="${origin}/tool"]`).click();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('status')).toHaveCount(0);
    await expect(text).toHaveCount(0);
    await expect(showPage.or(showText)).toHaveCount(0);
  });
});

test('a preview saves its page and folds into its title bar', async ({ desktopWindow }) => {
  await withLinks(desktopWindow, async ({ origin, panel, text }) => {
    await mkdir('.tmp/artifacts/link-panel-article', { recursive: true });
    // Saved from the page already open; the preview stays, and a link back finds it saved.
    const save = panel.getByRole('button', { name: /^(Save to |保存到)/ });
    const saved = panel.getByRole('button', { name: /^(Saved|已保存)$/ });
    await desktopWindow.locator(`[data-md-link-url="${origin}/two"]`).click();
    await expect(text).toContainText('Part two');
    await save.click();
    await expect(saved).toBeVisible();
    await text.locator(`[data-md-link-url="${origin}/one"]`).click();
    await expect(text).toContainText('Part one');
    await expect(save).toBeVisible();
    await panel.getByRole('button', { name: /^(Back|后退|返回)$/ }).click();
    await expect(saved).toBeVisible();

    await expect(panel.getByRole('button', { name: /^(Open in browser|在浏览器中打开)$/ })).toBeVisible();
    await panel.getByRole('button', { name: '127.0.0.1' }).click();
    await expect(desktopWindow.getByText(/^(Address copied\.|已复制网址。)$/)).toBeVisible();
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/toolbar.png' });

    // A right click on the title bar opens every command, and compact mode leaves only that bar.
    const fontSize = () => text.evaluate((node) => parseFloat(getComputedStyle(node).fontSize));
    const before = await fontSize();
    await panel.locator('header').click({ button: 'right', position: { x: 60, y: 12 } });
    await desktopWindow.getByRole('menuitem', { name: /^(Zoom in|放大)$/ }).click();
    expect(await fontSize()).toBeGreaterThan(before);
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/menu.png' });
    await desktopWindow.getByRole('menuitemcheckbox', { name: /^(Compact mode|紧凑模式)$/ }).click();
    await expect(saved).toHaveCount(0);
    await panel.locator('header').hover();
    await desktopWindow.screenshot({ path: '.tmp/artifacts/link-panel-article/compact.png' });
    await panel.getByRole('button', { name: /^(More|更多)$/ }).click();
    await desktopWindow.keyboard.press('Escape');
    await expect(desktopWindow.getByRole('menu')).toHaveCount(0);
    await expect(panel).toHaveCount(1);
    await panel.getByRole('button', { name: /^(More|更多)$/ }).click();
    await desktopWindow.getByRole('menuitemcheckbox', { name: /^(Compact mode|紧凑模式)$/ }).click();
    await expect(saved).toBeVisible();
  });
});
