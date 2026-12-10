import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { ElectronApplication, Locator, Page } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell } from './harness/settings';

const POST_TITLE = 'Paper boats on the delta';
const POST_BODY = 'Paper boats drift downstream past the reeds.';
const FEED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel>
  <title>Body Cloze Feed</title>
  <link>http://body-cloze.test/</link>
  <item>
    <title>${POST_TITLE}</title>
    <link>http://body-cloze.test/boats</link>
    <guid>body-cloze-boats</guid>
    <pubDate>Mon, 07 Dec 2026 08:00:00 GMT</pubDate>
    <description><![CDATA[<p>${POST_BODY}</p>]]></description>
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
    globalThis.__feedBodyClozeServer = server;
    return (server.address() as AddressInfo).port;
  }, FEED_XML);
}

async function removeFeedServer(app: ElectronApplication) {
  await app.evaluate(async () => {
    await new Promise<void>((resolve) => globalThis.__feedBodyClozeServer.close(() => resolve()));
  });
}

/** Persisted children of the saved post's Topic, read from the main process rather than the renderer. */
async function savedTopicChildren(page: Page) {
  return page.evaluate(async (title) => {
    const snapshot = await window.electronAPI?.invoke('load_workspace_list_snapshot', { includePdfOpenings: false });
    const nodes = Object.values(snapshot?.nodesById ?? {}) as Array<{
      anchorLink?: { kind?: string; locator?: { originalText?: string } } | null;
      id: string; parentNodeId: string | null; review: unknown; title: string;
    }>;
    // Saved posts land in the Inbox folder, so the Topic is found by its title, not by sitting at the root.
    const topic = nodes.find(node => node.title === title && !node.anchorLink);
    return nodes
      .filter(node => topic && node.parentNodeId === topic.id)
      .map(node => ({
        kind: node.anchorLink?.kind ?? null,
        reviewable: node.review !== null,
        text: node.anchorLink?.locator?.originalText ?? ''
      }));
  }, POST_TITLE);
}

/** Subscribes to the test feed and opens its one post, which is not in the library yet. */
async function openUnsavedPost(desktopApp: ElectronApplication, desktopWindow: Page) {
  const port = await installFeedServer(desktopApp);
  await desktopWindow.evaluate(() => window.localStorage.setItem('foliole-app-language', 'en'));
  await desktopWindow.reload();
  await expectWorkspaceShell(desktopWindow);
  await desktopWindow.waitForFunction(() => window.__folioleWorkspaceDebug?.isHydrated());
  const libraryDocument = await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId() ?? null);

  // The test feed is served from 127.0.0.1, which Feed fetches only once local addresses are allowed.
  await desktopWindow.evaluate(async () => {
    const current = await window.electronAPI?.invoke('load_feed_fetch_settings');
    await window.electronAPI?.invoke('save_feed_fetch_settings', { ...current, allowPrivateNetwork: true });
  });

  const ribbon = desktopWindow.getByRole('region', { name: /Left toolbar|左侧工具栏/ });
  await ribbon.getByRole('button', { name: 'Open Feed' }).click();
  const feedView = desktopWindow.getByTestId('feed-view');
  await feedView.getByRole('button', { name: 'Add subscription' }).click();
  const address = desktopWindow.getByTestId('feed-management').getByRole('textbox', { name: 'Feed or website address' });
  await address.fill(`http://127.0.0.1:${port}/feed.xml`);
  await address.press('Enter');
  await feedView.getByText(POST_TITLE).first().click({ timeout: 15_000 });

  const reader = desktopWindow.getByTestId('feed-article-reader');
  return { feedView, libraryDocument, reader };
}

/** Saves the opened post, and returns once the reader shows the library Topic. */
async function openSavedPost(desktopApp: ElectronApplication, desktopWindow: Page) {
  const { feedView, libraryDocument, reader } = await openUnsavedPost(desktopApp, desktopWindow);
  await reader.getByRole('button', { name: 'Save to library' }).click();
  // The post carries only its RSS summary, so saving first offers to fetch the full text.
  await desktopWindow.getByRole('button', { name: 'Save summary' }).click();
  // The reader switches to the library Topic once the post is saved.
  await expect(reader).toHaveAttribute('data-feed-reader-source', 'topic', { timeout: 15_000 });

  return { feedView, libraryDocument, reader };
}

async function dragAcrossBody(page: Page, reader: Locator) {
  const body = reader.locator('.cm-content').getByText(POST_BODY);
  const box = (await body.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
}

test('a cloze made on a saved Feed post lands under its library Topic without moving the library', async ({ desktopApp, desktopWindow }) => {
  try {
    const { feedView, libraryDocument, reader } = await openSavedPost(desktopApp, desktopWindow);
    await dragAcrossBody(desktopWindow, reader);
    await desktopWindow.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Cloze' }).click();

    await expect.poll(() => savedTopicChildren(desktopWindow)).toEqual([expect.objectContaining({ kind: 'cloze', reviewable: true })]);
    // The first drag after opening the post selects body text only, not the hidden source lines or the title.
    const [cloze] = await savedTopicChildren(desktopWindow);
    expect(cloze!.text.length).toBeGreaterThan(0);
    expect(POST_BODY).toContain(cloze!.text);
    // One cloze can be drawn as several marked spans, so the reader only needs to show it.
    await expect(reader.locator('.cm-md-cloze').first()).toBeVisible();
    await expect(feedView).toBeVisible();
    expect(await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId() ?? null)).toBe(libraryDocument);
  } finally {
    await removeFeedServer(desktopApp);
  }
});


test('a saved highlight in Feed can be widened by its handle and opened in the library', async ({ desktopApp, desktopWindow }) => {
  try {
    const { feedView, reader } = await openSavedPost(desktopApp, desktopWindow);
    await dragAcrossBody(desktopWindow, reader);
    await desktopWindow.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();
    await expect.poll(() => savedTopicChildren(desktopWindow)).toEqual([expect.objectContaining({ kind: 'highlight' })]);
    const [before] = await savedTopicChildren(desktopWindow);

    // Clicking the saved highlight offers its own toolbar and range handles in Feed.
    await reader.locator('.cm-md-highlight').first().click();
    const toolbar = desktopWindow.locator('[data-annotation-toolbar="true"]');
    await expect(toolbar.getByRole('button', { name: 'Open' })).toBeVisible();
    const handles = desktopWindow.locator('[data-highlight-range-handle="true"]');
    await expect(handles).toHaveCount(2);

    // The drag started inside the post, so dragging the start handle to the left widens the saved range.
    const end = (await handles.nth(0).boundingBox())!;
    await desktopWindow.mouse.move(end.x + end.width / 2, end.y + end.height / 2);
    await desktopWindow.mouse.down();
    await desktopWindow.mouse.move(end.x + end.width / 2 - 60, end.y + end.height / 2, { steps: 8 });
    await desktopWindow.mouse.up();
    await expect.poll(async () => (await savedTopicChildren(desktopWindow))[0]?.text.length ?? 0).toBeGreaterThan(before!.text.length);

    // "Open" leaves Feed and shows the highlight in the library.
    await reader.locator('.cm-md-highlight').first().click();
    await toolbar.getByRole('button', { name: 'Open' }).click();
    await expect(feedView).toBeHidden();
  } finally {
    await removeFeedServer(desktopApp);
  }
});

test('the highlight shortcut works on a saved Feed post without leaving Feed, and single keys wait while text is selected', async ({ desktopApp, desktopWindow }) => {
  try {
    const { feedView, libraryDocument, reader } = await openSavedPost(desktopApp, desktopWindow);
    await dragAcrossBody(desktopWindow, reader);
    // "s" would save the post and "m" would mark it read, but both wait while text is selected.
    const readToggle = desktopWindow.getByTestId('feed-read-toggle');
    const readBefore = await readToggle.getAttribute('aria-pressed');
    await desktopWindow.keyboard.press('m');
    await desktopWindow.waitForTimeout(500);
    await expect(readToggle).toHaveAttribute('aria-pressed', readBefore!);
    await desktopWindow.keyboard.press('Alt+z');
    await expect.poll(() => savedTopicChildren(desktopWindow)).toEqual([expect.objectContaining({ kind: 'highlight' })]);
    await expect(feedView).toBeVisible();
    expect(await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId() ?? null)).toBe(libraryDocument);
  } finally {
    await removeFeedServer(desktopApp);
  }
});

test('the first highlight on a post not in the library saves its text and annotates it in place', async ({ desktopApp, desktopWindow }) => {
  try {
    const { feedView, libraryDocument, reader } = await openUnsavedPost(desktopApp, desktopWindow);
    await expect(reader).toHaveAttribute('data-feed-reader-source', 'feed');
    await dragAcrossBody(desktopWindow, reader);
    await desktopWindow.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();

    // The reader turns into the saved Topic and the highlight is a child of it, with no full-text prompt on the way.
    await expect(reader).toHaveAttribute('data-feed-reader-source', 'topic', { timeout: 15_000 });
    await expect.poll(() => savedTopicChildren(desktopWindow)).toEqual([expect.objectContaining({ kind: 'highlight' })]);
    const [highlight] = await savedTopicChildren(desktopWindow);
    expect(highlight!.text.length).toBeGreaterThan(0);
    expect(POST_BODY).toContain(highlight!.text);
    await expect(reader.locator('.cm-md-highlight').first()).toBeVisible();
    await expect(feedView).toBeVisible();
    expect(await desktopWindow.evaluate(() => window.__folioleWorkspaceDebug?.getActiveNodeId() ?? null)).toBe(libraryDocument);
  } finally {
    await removeFeedServer(desktopApp);
  }
});

test('the first highlight on a post whose Topic is in the trash restores it and annotates it in place', async ({ desktopApp, desktopWindow }) => {
  try {
    const { feedView, reader } = await openSavedPost(desktopApp, desktopWindow);
    await desktopWindow.evaluate(async (title) => {
      const snapshot = await window.electronAPI?.invoke('load_workspace_list_snapshot', { includePdfOpenings: false });
      const topic = (Object.values(snapshot?.nodesById ?? {}) as Array<{ anchorLink?: unknown; id: string; title: string }>)
        .find(node => node.title === title && !node.anchorLink)!;
      await window.electronAPI!.invoke('soft_delete_nodes', { nodeIds: [topic.id], deletedAt: new Date().toISOString() });
    }, POST_TITLE);
    // Feed shows the post's own text again, with the save button offering the way back.
    await desktopWindow.reload();
    await expectWorkspaceShell(desktopWindow);
    const ribbon = desktopWindow.getByRole('region', { name: /Left toolbar|左侧工具栏/ });
    if (!(await feedView.isVisible())) await ribbon.getByRole('button', { name: 'Open Feed' }).click();
    await feedView.getByText(POST_TITLE).first().click({ timeout: 15_000 });
    await expect(reader).toHaveAttribute('data-feed-reader-source', 'feed');
    await dragAcrossBody(desktopWindow, reader);
    await desktopWindow.locator('[data-annotation-toolbar="true"]').getByRole('button', { name: 'Highlight' }).click();
    await expect(reader).toHaveAttribute('data-feed-reader-source', 'topic', { timeout: 15_000 });
    await expect.poll(() => savedTopicChildren(desktopWindow)).toEqual([expect.objectContaining({ kind: 'highlight' })]);
    await expect(feedView).toBeVisible();
  } finally {
    await removeFeedServer(desktopApp);
  }
});

declare global {
  var __feedBodyClozeServer: Server;
}
