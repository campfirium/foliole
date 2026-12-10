import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ElectronApplication } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Release Feed Site</title>
  <link>http://release-feed.test/</link>
  <item>
    <title>Rivers carry the reading</title>
    <link>http://release-feed.test/rivers</link>
    <guid>release-feed-rivers</guid>
    <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
    <description><![CDATA[<p>Release builds now read subscriptions about rivers and deltas.</p>]]></description>
  </item>
</channel></rss>`;

/** Serves one RSS document from the main process, where the Feed fetcher runs. */
async function installFeedServer(app: ElectronApplication) {
  return app.evaluate(async (_electron, xml) => {
    const moduleApi = process.getBuiltinModule('module');
    const require = moduleApi.createRequire(`${process.cwd()}/package.json`);
    const http = require('node:http');
    const server: Server = http.createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' });
      response.end(xml);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    globalThis.__feedReleaseServer = server;
    return (server.address() as AddressInfo).port;
  }, FEED_XML);
}

async function removeFeedServer(app: ElectronApplication) {
  await app.evaluate(async () => {
    await new Promise<void>((resolve) => globalThis.__feedReleaseServer.close(() => resolve()));
  });
}

test('release builds show the Feed entry, subscribe and read a post', async ({ desktopApp, desktopWindow }, testInfo) => {
  const port = await installFeedServer(desktopApp);
  try {
    await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
    await desktopWindow.reload();
    await expectWorkspaceShell(desktopWindow);
    // The test feed is served from 127.0.0.1, which Feed fetches only once local addresses are allowed.
    await desktopWindow.evaluate(async () => {
      const current = await window.electronAPI?.invoke('load_feed_fetch_settings');
      await window.electronAPI?.invoke('save_feed_fetch_settings', { ...current, allowPrivateNetwork: true });
    });

    const ribbon = desktopWindow.getByRole('region', { name: /Left toolbar|左侧工具栏/ });
    await ribbon.getByRole('button', { name: 'Open Feed' }).click();
    const feedView = desktopWindow.getByTestId('feed-view');
    await expect(feedView).toBeVisible();

    const addSubscription = feedView.getByRole('button', { name: 'Add subscription' });
    await addSubscription.click();
    const management = desktopWindow.getByTestId('feed-management');
    const address = management.getByRole('textbox', { name: 'Feed or website address' });
    await expect(address).toBeFocused();
    await expect(desktopWindow.getByRole('dialog', { name: 'Add subscription' })).toHaveCount(0);
    await testInfo.attach('feed-subscription-form', {
      body: await desktopWindow.screenshot({ path: '.tmp/artifacts/T962-11/feed-subscription-form.png' }),
      contentType: 'image/png'
    });
    await address.fill(`http://127.0.0.1:${port}/feed.xml`);
    await address.press('Enter');
    await expect(management.getByText('Release Feed Site')).toBeVisible({ timeout: 15_000 });
    await expect(address).toHaveValue('');
    await management.getByRole('button', { name: 'Back' }).focus();
    await addSubscription.click();
    await expect(address).toBeFocused();

    await expect(feedView.getByRole('treeitem', { name: /Release Feed Site/ })).toBeVisible({ timeout: 15_000 });
    await feedView.getByText('Rivers carry the reading').first().click();
    // The reader sits in the document column, beside the Feed list columns.
    await expect(desktopWindow.getByTestId('feed-article-reader').getByText('Release builds now read subscriptions about rivers and deltas.')).toBeVisible();

    await testInfo.attach('feed-release-entry', {
      body: await desktopWindow.screenshot({ path: '.tmp/artifacts/T962-0-8/feed-release-entry.png' }),
      contentType: 'image/png'
    });
  } finally {
    await removeFeedServer(desktopApp);
  }
});

declare global {
  var __feedReleaseServer: Server;
}
