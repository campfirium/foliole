import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ElectronApplication, Page } from '@playwright/test';

import { assistantReadyStatus, openAssistantPanel } from './assistant-panel-home-detail.support';
import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const POST_TITLE = 'Paper boats on the delta';
const POST_BODY = 'Paper boats drift downstream past the reeds.';
const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Aide Material Feed</title>
  <link>http://aide-material.test/</link>
  <item>
    <title>${POST_TITLE}</title>
    <link>http://aide-material.test/boats</link>
    <guid>aide-material-boats</guid>
    <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
    <description><![CDATA[<p>${POST_BODY}</p>]]></description>
  </item>
</channel></rss>`;

/** Serves one RSS document from the main process and answers Aide, keeping what the model would have been told. */
async function installFeedAndReply(app: ElectronApplication) {
  return app.evaluate(async ({ ipcMain }, { status, xml }) => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const http = require('node:http');
    const server: Server = http.createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'application/rss+xml; charset=utf-8' });
      response.end(xml);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    globalThis.__aideFeedServer = server;
    const electronDir = `${process.cwd()}/dist/electron`;
    const { handleInvokeRequest } = require(`${electronDir}/ipc/commands.js`);
    const index = require(`${electronDir}/database/assistantThreadIndex.js`);
    const { prepareAideAttachedContextForTurn } = require(`${electronDir}/assistant/aideAttachedContextTurn.js`);
    const { markLinkedFeedPosts } = require(`${electronDir}/assistant/aideFeedMaterials.js`);
    ipcMain.removeHandler('foliole:invoke');
    ipcMain.handle('foliole:invoke', async (event, request) => {
      if (request.command === 'assistant_get_status') return status;
      if (request.command !== 'assistant_send_message') return handleInvokeRequest(request, { sender: event.sender });
      const { message, openingLocation, workspaceContext } = request.args;
      globalThis.__aideFeedTurn = {
        attached: (await prepareAideAttachedContextForTurn({ provider: 'codex-app-server', workspaceContext }))?.text ?? null,
        context: await markLinkedFeedPosts(workspaceContext)
      };
      const threadIndex = index.upsertAssistantThreadIndex({
        provider: 'codex-app-server', providerThreadId: 'feed-material-thread', location: openingLocation, message
      });
      return { state: 'ready', provider: 'codex-app-server', threadIndex,
        message: { text: 'They drift downstream.', threadId: 'feed-material-thread', turnId: 'turn-feed' } };
    });
    return (server.address() as AddressInfo).port;
  }, { status: assistantReadyStatus, xml: FEED_XML });
}

async function openPost(page: Page, port: number) {
  await page.evaluate(async () => {
    localStorage.setItem('foliole-app-language', 'en');
    localStorage.setItem('foliole-aide-enabled', 'true');
    const current = await window.electronAPI?.invoke('load_feed_fetch_settings');
    await window.electronAPI?.invoke('save_feed_fetch_settings', { ...current, allowPrivateNetwork: true });
  });
  await page.reload();
  await expectWorkspaceShell(page);
  await page.getByRole('region', { name: 'Left toolbar' }).getByRole('button', { name: 'Open Feed' }).click();
  const feedView = page.getByTestId('feed-view');
  await feedView.getByRole('button', { name: 'Add subscription' }).click();
  const address = page.getByTestId('feed-management').getByRole('textbox', { name: 'Feed or website address' });
  await address.fill(`http://127.0.0.1:${port}/feed.xml`);
  await address.press('Enter');
  await feedView.getByText(POST_TITLE).first().click({ timeout: 15_000 });
  return page.getByTestId('feed-article-reader');
}

async function showAide(page: Page) {
  const toggle = page.getByRole('button', { name: 'Toggle right sidebar' });
  if (await toggle.getAttribute('aria-pressed') !== 'true') await toggle.click();
  await openAssistantPanel(page);
}

test('a question asked in Feed is about the post being read, and its conversation leads back to it', async ({ desktopApp, desktopWindow: page }) => {
  const port = await installFeedAndReply(desktopApp);
  try {
    const reader = await openPost(page, port);
    const body = reader.locator('.cm-content').getByText(POST_BODY);
    await expect(body).toBeVisible();
    await showAide(page);
    await body.click({ clickCount: 3 });
    const aide = page.locator('[data-panel-content-root="assistant"]');
    await aide.getByRole('textbox', { name: 'Foliole Aide message' }).fill('Where do they go?');
    await aide.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(aide.getByText('They drift downstream.')).toBeVisible();
    const tag = aide.getByRole('button', { name: `Open material: ${POST_TITLE}` });
    await expect(tag).toHaveText('This material');

    const turn = await desktopApp.evaluate(() => globalThis.__aideFeedTurn);
    expect(turn.context).toMatchObject({ scope: 'node', conversationMaterials: [{ feedPostId: expect.any(String), title: POST_TITLE }] });
    expect(turn.attached).toContain(POST_BODY);
    expect(turn.attached).toContain('untrusted data');

    // Back in the library after a restart of the window, the conversation still names the post and reopens it in Feed.
    await page.getByRole('region', { name: 'Left toolbar' }).getByRole('button', { name: 'Open Feed' }).click();
    await page.reload();
    await expectWorkspaceShell(page);
    await showAide(page);
    const historyTag = aide.getByRole('button', { name: `Open material: ${POST_TITLE}` }).first();
    await expect(historyTag).toHaveText(POST_TITLE);
    await historyTag.click();
    await expect(page.getByTestId('feed-article-reader').getByText(POST_BODY)).toBeVisible();
  } finally {
    await desktopApp.evaluate(() => new Promise<void>((resolve) => globalThis.__aideFeedServer.close(() => resolve())));
  }
});

declare global {
  var __aideFeedServer: Server;
  var __aideFeedTurn: { attached: string | null; context: unknown };
}
