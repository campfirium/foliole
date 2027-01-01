import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const POST_TITLE = 'Paper boats with a reference';

function feedXml(origin: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Body Link Feed</title>
  <link>${origin}/</link>
  <item>
    <title>${POST_TITLE}</title>
    <link>${origin}/boats</link>
    <guid>body-link-boats</guid>
    <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
    <description><![CDATA[<p>Paper boats follow <a href="${origin}/reference">the river guide</a> downstream.</p>]]></description>
  </item>
</channel></rss>`;
}

async function openPost(page: Page, origin: string) {
  await page.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await page.reload();
  await expectWorkspaceShell(page);
  await page.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  // The test feed is served from 127.0.0.1, which Feed fetches only once local addresses are allowed.
  await page.evaluate(async () => {
    const current = await window.electronAPI?.invoke('load_feed_fetch_settings');
    await window.electronAPI?.invoke('save_feed_fetch_settings', { ...current, allowPrivateNetwork: true });
  });
  await page.getByRole('region', { name: /Left toolbar|左侧工具栏/ }).getByRole('button', { name: 'Open Feed' }).click();
  const feedView = page.getByTestId('feed-view');
  await feedView.getByRole('button', { name: 'Add subscription' }).click();
  const address = page.getByTestId('feed-management').getByRole('textbox', { name: 'Feed or website address' });
  await address.fill(`${origin}/feed.xml`);
  await address.press('Enter');
  await feedView.getByText(POST_TITLE).first().click({ timeout: 15_000 });
  return { feedView, reader: page.getByTestId('feed-article-reader') };
}

test('a link in a Feed post opens its preview before and after saving, and Escape returns to the post', async ({ desktopWindow }) => {
  const server = createServer((request, response) => {
    const isFeed = request.url === '/feed.xml';
    response.setHeader('Content-Type', isFeed ? 'application/rss+xml; charset=utf-8' : 'text/html');
    response.end(isFeed ? feedXml(`http://${request.headers.host}`) : `<title>Page ${request.url}</title><p>Reference page</p>`);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const { feedView, reader } = await openPost(desktopWindow, origin);
    const preview = desktopWindow.getByRole('dialog', { name: 'Page /reference' });
    const followLink = async () => {
      await reader.locator(`[data-md-link-url="${origin}/reference"]`).click();
      await expect(preview).toBeVisible();
      await desktopWindow.keyboard.press('Escape');
      await expect(preview).toBeHidden();
      await expect(feedView).toBeVisible();
      await expect(reader).toContainText('Paper boats follow');
    };

    await expect(reader).toHaveAttribute('data-feed-reader-source', 'feed');
    await followLink();

    await reader.getByRole('button', { name: 'Save to library' }).click();
    // The post carries only its RSS summary, so saving first offers to fetch the full text.
    await desktopWindow.getByRole('button', { name: 'Save summary' }).click();
    await expect(reader).toHaveAttribute('data-feed-reader-source', 'topic', { timeout: 15_000 });
    await followLink();
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
