// @vitest-environment node
import { promises as fs } from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
const pageFetch = vi.hoisted(() => vi.fn<(url: string) => Promise<Response>>());
vi.mock('electron', () => ({
  app: { getPath: () => appDataDir, getVersion: () => '0.0.0', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  net: {},
  session: { fromPartition: () => ({}) }
}));
vi.mock('../manualRedirectFetch.js', () => ({ fetchWithManualRedirect: (_net: unknown, url: string) => pageFetch(url) }));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import { cloudFetchingSubscriptionList } from '../../lib/core/feed/cloudFetchingRules.js';
import { setFeedItemsRead } from '../../lib/core/feed/feedItemQueries.js';
import { FEED_FETCH_SETTINGS_KEY } from '../../lib/core/feed/feedSchedule.js';
import { getFeedSubscription, listFeedItems, listFeedSubscriptions, updateFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { feedUrlFingerprint } from '../../lib/core/feed/feedSyncPayloads.js';
import { webListAddress } from '../../lib/core/feed/webListRule.js';
import { buildAgentCliBody } from '../../scripts/agent-control/foliole-agent-arguments.mjs';
import {
  closeAgentControlTestServer, readAgentControlTestResponseJson, startAgentControlTestServer
} from '../agentControl/agentControlTestServer.js';
import { closeDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { saveJsonSetting } from '../database/settingsStore.js';

import { addFeedSubscription, refreshFeedSubscription } from './feedFetcher.js';
import { createFeedFetcherDeps, openFeedDatabase, runFeedFetchExclusive } from './feedRuntime.js';
import { releaseInspectedWebList } from './feedWebListRule.js';

const PAGE = 'https://lab.example/news';
const SELECTOR = '.news a.item';
/** Posts the automatic detection misses (short names, other sites) next to a list it takes instead. */
const news = (names: string[]) => `<html><head><title>Lab news</title></head><body><main>
  <div class="news">${names.map((name) => `<p><a class="item" href="https://${name}.example/post">${name}</a></p>`).join('')}</div>
  <ul>${[1, 2, 3, 4].map((index) => `<li><a href="/people/${index}">A colleague with a long name ${index}</a></li>`).join('')}</ul>
  </main></body></html>`;

let endpoint = '';
let html = '';
let server: http.Server;
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-web-list-rule-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: true });
  ({ endpoint, server } = await startAgentControlTestServer());
  html = news(['one', 'two']);
  pageFetch.mockReset().mockImplementation(async (url) => url.startsWith(PAGE)
    ? new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', etag: '"v1"' } })
    : new Response('', { status: 404 }));
});

afterEach(async () => {
  releaseInspectedWebList();
  await closeAgentControlTestServer(server);
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function command(name: string, flags: Record<string, string>) {
  const built = buildAgentCliBody(`web-capture/${name}`, flags) as { body: unknown; ok: boolean };
  const response = await fetch(`${endpoint}/agent-control/v1/web-capture/${name}`, {
    body: JSON.stringify(built.body), headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, method: 'POST'
  });
  return { body: await readAgentControlTestResponseJson(response), status: response.status };
}

const save = (links = SELECTOR, flags: Record<string, string> = {}) => command('rules-save', { links_selector: links, url: PAGE, ...flags });
const refresh = (id: string) => refreshFeedSubscription(createFeedFetcherDeps(), id);
// New posts queue for their full text in the background, so the library is read in turn like everywhere else.
const library = <T>(read: (sqlite: ReturnType<typeof openFeedDatabase>) => T) => runWithDatabaseConnectionOwner(() => read(openFeedDatabase()));
const posts = (sourceId: string) => library((sqlite) => listFeedItems(sqlite, { filter: 'all', sourceId }));
const titles = async (sourceId: string) => (await posts(sourceId)).map((item) => item.title).sort();
const subscriptions = () => library(listFeedSubscriptions);
const stored = (id: string) => library((sqlite) => getFeedSubscription(sqlite, id)!);
const add = (rule: string) => addFeedSubscription(createFeedFetcherDeps(), { url: webListAddress(PAGE, rule) });

it('tries a links selector, subscribes to the page with it, and adds only its new posts later', async () => {
  const found = (await command('inspect', { show: 'posts', url: PAGE })).body.result as { lists: { posts: { title: string }[] }[] };
  expect(found.lists.flatMap((list) => list.posts.map((post) => post.title))).not.toContain('one');
  const tried = await command('inspect', { links_selector: SELECTOR, url: PAGE });
  expect(tried.body).toMatchObject({ final_url: PAGE, result: { post_count: 2, status: 'posts' }, untrusted_content: true });
  expect((await command('inspect', { links_selector: '.gone a', url: PAGE })).body.result).toMatchObject({ reason: 'no_posts', status: 'failed' });
  expect(pageFetch.mock.calls.filter(([url]) => url === PAGE)).toHaveLength(1);
  expect(await subscriptions()).toEqual([]);

  const { body } = await save();
  expect(body).toMatchObject({ new_post_count: 2, post_count: 2, status: 'subscribed', subscription: { links_selector: SELECTOR, title: 'Lab news', url: PAGE } });
  const { id } = body.subscription as { id: string };
  expect(await titles(id)).toEqual(['one', 'two']);
  expect(await stored(id)).toMatchObject({ autoFullText: true, lastError: null });
  expect(cloudFetchingSubscriptionList(await subscriptions())).toEqual([]);
  expect((await command('rules-list', {})).body).toMatchObject({ list_rules: [{ id, links_selector: SELECTOR }], rules: [] });

  const many = ['nine', 'four', 'seven', 'five', 'eight', 'six'];
  html = news([...many, 'one', 'two']);
  await expect(refresh(id)).resolves.toMatchObject({ error: null, inserted: 6 });
  // The page gives no dates, so its own order stands.
  expect((await posts(id)).map((item) => item.title)).toEqual([...many, 'one', 'two']);
});

it('changes the list of a subscription and keeps its id, read posts and full text choice', async () => {
  const { subscription } = await add('/people/');
  const [first] = await posts(subscription.id);
  await library((sqlite) => {
    setFeedItemsRead(sqlite, { itemIds: [first!.id], value: true });
    updateFeedSubscription(sqlite, subscription.id, { autoFullText: false }, new Date().toISOString());
  });

  expect((await save()).body).toMatchObject({ new_post_count: 2, status: 'changed', subscription: { id: subscription.id } });
  expect(await subscriptions()).toHaveLength(1);
  expect(await stored(subscription.id)).toMatchObject({ autoFullText: false, feedUrl: webListAddress(PAGE, SELECTOR) });
  const items = await posts(subscription.id);
  expect(items).toHaveLength(6);
  expect(items.find((item) => item.id === first!.id)).toMatchObject({ isRead: true });
  await expect(refresh(subscription.id)).resolves.toMatchObject({ error: null, inserted: 0 });
});

it('fails without adding posts once the selector finds nothing, and saves no such selector', async () => {
  const { id } = (await save()).body.subscription as { id: string };
  await expect(save('.gone a')).resolves.toEqual({ body: { error: 'no_posts_found' }, status: 409 });
  expect((await stored(id)).feedUrl).toBe(webListAddress(PAGE, SELECTOR));
  html = news(['one', 'two', 'three']).replace('class="news"', 'class="redesigned"');
  await expect(refresh(id)).resolves.toMatchObject({ error: expect.stringContaining('layout may have changed'), inserted: 0 });
  expect(await titles(id)).toEqual(['one', 'two']);
});

it('waits for a refresh under the old rule, whose cached answer would hide the new posts', async () => {
  const { subscription } = await add('/people/');
  let answer: () => void = () => {};
  const held = new Promise<void>((resolve) => { answer = resolve; });
  pageFetch.mockImplementationOnce(async () => { await held; return new Response(html, { headers: { 'content-type': 'text/html', etag: '"v2"' } }); });
  const running = runFeedFetchExclusive(() => refresh(subscription.id));
  const saving = save();
  await new Promise((resolve) => { setTimeout(resolve, 50); });
  expect((await stored(subscription.id)).feedUrl).toBe(webListAddress(PAGE, '/people/'));
  expect((await command('rules-list', {})).status).toBe(200);
  answer();
  await running;
  expect((await saving).body).toMatchObject({ status: 'changed' });
  expect(await stored(subscription.id)).toMatchObject({ etag: '"v1"', feedUrl: webListAddress(PAGE, SELECTOR) });
});

it('finds the subscription through a redirect and asks which one when the page has several', async () => {
  const people = (await add('/people/')).subscription;
  pageFetch.mockImplementationOnce(async () => new Response(null, { headers: { location: PAGE }, status: 302 }));
  expect((await command('rules-save', { links_selector: SELECTOR, url: 'https://short.example/n' })).body)
    .toMatchObject({ status: 'changed', subscription: { id: people.id } });
  const second = (await add('/people/')).subscription;
  // The former list still names the subscription that moved on.
  expect(second.id).toBe(people.id);
  const other = (await add('.news p:first-child a')).subscription;
  expect(other.id).not.toBe(people.id);
  const several = (await save('ul a')).body as { status: string; subscriptions: { id: string }[] };
  expect(several.status).toBe('several_subscriptions');
  expect(several.subscriptions.map(({ id }) => id).sort()).toEqual([other.id, people.id].sort());
  expect((await save('ul a', { id: other.id })).body).toMatchObject({ status: 'changed', subscription: { id: other.id } });
  await expect(save(SELECTOR, { id: other.id })).resolves.toEqual({ body: { error: 'list_already_subscribed' }, status: 409 });
  await expect(save('ul a', { id: 'missing' })).resolves.toEqual({ body: { error: 'subscription_not_found' }, status: 404 });
});

it('keeps the site feed that was added by the address of the page', async () => {
  const rss = '<rss version="2.0"><channel><title>Lab feed</title><item><title>From the feed</title><link>https://lab.example/a</link></item></channel></rss>';
  pageFetch.mockImplementation(async (url) => url === 'https://lab.example/rss.xml'
    ? new Response(rss, { headers: { 'content-type': 'application/rss+xml' } })
    : new Response(html.replace('</head>', '<link rel="alternate" type="application/rss+xml" href="/rss.xml"></head>'), { headers: { 'content-type': 'text/html' } }));
  const feed = (await addFeedSubscription(createFeedFetcherDeps(), { url: PAGE })).subscription;
  expect(feed.feedUrl).toBe('https://lab.example/rss.xml');
  expect((await save()).body).toMatchObject({ post_count: 2, status: 'subscribed' });
  expect(await subscriptions()).toHaveLength(2);
  expect(await stored(feed.id)).toMatchObject({ feedUrl: 'https://lab.example/rss.xml' });
  expect(await titles(feed.id)).toEqual(['From the feed']);
});

it('leaves a page another computer follows alone, and says why a rule cannot be saved', async () => {
  await library((sqlite) => sqlite.prepare(`INSERT INTO feed.feed_sources (id, title, url_fingerprint, fetcher_device_key)
    VALUES ('remote', 'Lab news', ?, 'other-device')`).run(feedUrlFingerprint(PAGE)));
  await expect(save()).resolves.toEqual({ body: { error: 'subscription_fetched_by_another_computer' }, status: 409 });
  expect(await subscriptions()).toEqual([]);
  await expect(save('a[')).resolves.toEqual({ body: { error: 'invalid_selector' }, status: 400 });
  await expect(command('inspect', { content_selector: 'p', links_selector: 'a', url: PAGE }))
    .resolves.toEqual({ body: { error: 'conflicting_options' }, status: 400 });
  pageFetch.mockResolvedValueOnce(new Response('', { status: 503 }));
  await expect(save()).resolves.toEqual({ body: { error: 'page_unreachable' }, status: 409 });
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: false });
  await expect(save()).resolves.toEqual({ body: { error: 'feed_disabled' }, status: 409 });
});
