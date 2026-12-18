// @vitest-environment node
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { getFeedSubscription, listFeedItems, listFeedSubscriptions } from '../../lib/core/feed/feedStore.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';
import { webListAddress } from '../../lib/core/feed/webListRule.js';

import {
  addFeedSubscription,
  FeedWebPageError,
  refreshAllFeedSubscriptions,
  refreshFeedSubscription,
  type FeedFetcherDeps
} from './feedFetcher.js';
import { FEED_MAX_RESPONSE_BYTES, type FeedFetch, requestFeed } from './feedHttp.js';
import { createFeedTestMainDatabase, setFeedTestAllowPrivateNetwork } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

type Handler = (request: http.IncomingMessage, response: http.ServerResponse) => void;

let root = '';
let sqlite: import('better-sqlite3').Database;
let server: http.Server;
let base = '';
let routes: Record<string, Handler> = {};
let requests: { headers: http.IncomingHttpHeaders; url: string }[] = [];
let clock = Date.parse('2026-12-08T00:00:00.000Z');

function rss(items: number[]) {
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Local</title><link>${base}/</link>${
    items.map((index) => `<item><title>Post ${index}</title><guid>p${index}</guid><link>${base}/p/${index}</link>
      <pubDate>${new Date(Date.UTC(2026, 0, 1 + index)).toUTCString()}</pubDate><description>Body ${index}</description></item>`).join('')
  }</channel></rss>`;
}

function deps(): FeedFetcherDeps {
  return {
    fetch: (url, init) => fetch(url, init),
    now: () => clock,
    process: async (input) => processFeedResponse(input),
    sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-fetch-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  // The test server is on 127.0.0.1; tests that check the switch turn it off again.
  setFeedTestAllowPrivateNetwork(sqlite, true);
  routes = {};
  requests = [];
  clock = Date.parse('2026-12-08T00:00:00.000Z');
  server = http.createServer((request, response) => {
    requests.push({ headers: request.headers, url: request.url ?? '' });
    const handler = routes[request.url ?? ''];
    if (handler) handler(request, response);
    else response.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  sqlite.close();
  await fs.rm(root, { recursive: true, force: true });
});

it('finds the feed a page only links to in its body, and goes on to the usual paths when that link is not a feed', async () => {
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end('<html><body><footer><a href="/elsewhere/rss">RSS</a></footer></body></html>');
  routes['/elsewhere/rss'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss([1]));
  const linked = await addFeedSubscription(deps(), { url: `${base}/` });
  expect(linked.subscription.feedUrl).toBe(`${base}/elsewhere/rss`);

  routes['/second'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end('<html><body><a href="/not-a-feed/rss">RSS</a></body></html>');
  routes['/not-a-feed/rss'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<html></html>');
  routes['/feed'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss([1, 2]));
  const fallback = await addFeedSubscription(deps(), { url: `${base}/second` });
  expect(fallback.subscription.feedUrl).toBe(`${base}/feed`);
});

it('does not send a link to another site the private-network permission', async () => {
  const other = base.replace('127.0.0.1', 'localhost');
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end(`<html><body><a href="${other}/outside/rss">RSS</a></body></html>`);
  routes['/outside/rss'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss([1]));
  await expect(addFeedSubscription(deps(), { url: `${base}/` })).rejects.toThrow(/No feed was found/);
  expect(requests.map((request) => request.url)).not.toContain('/outside/rss');
});

it('subscribes from a website page, stores the newest 20 posts and reads them back', async () => {
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end('<html><head><link rel="alternate" type="application/rss+xml" href="/feed.xml"></head></html>');
  routes['/feed.xml'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml', etag: '"v1"' })
    .end(rss(Array.from({ length: 25 }, (_, index) => index)));
  const { inserted, subscription } = await addFeedSubscription(deps(), { url: `${base}/` });
  expect(inserted).toBe(20);
  expect(subscription).toMatchObject({ feedUrl: `${base}/feed.xml`, title: 'Local', etag: '"v1"', failureCount: 0 });
  const items = listFeedItems(sqlite);
  expect(items[0]).toMatchObject({ title: 'Post 24', summary: 'Body 24', siteName: 'Local' });
  expect(items.map((item) => item.title)).not.toContain('Post 4');
});

it('refuses loopback feeds unless the global local-network switch is on', async () => {
  routes['/feed.xml'] = (_, response) => response.writeHead(200).end(rss([1]));
  setFeedTestAllowPrivateNetwork(sqlite, false);
  await expect(addFeedSubscription(deps(), { url: `${base}/feed.xml` })).rejects.toThrow(/private network/);
  expect(requests).toHaveLength(0);
  setFeedTestAllowPrivateNetwork(sqlite, true);
  const { subscription } = await addFeedSubscription(deps(), { url: `${base}/feed.xml` });
  // A local address is kept off the cloud by its address alone.
  expect(subscription).toMatchObject({ allowPrivateNetwork: true, localOnly: true });
  setFeedTestAllowPrivateNetwork(sqlite, false);
  expect((await refreshFeedSubscription(deps(), subscription.id)).error).toMatch(/private network/);
});

it('lets only a feed whose own address is local reach the local network, not a redirect from the internet', async () => {
  // A public feed that redirects to this computer stays blocked with the switch on.
  const toLoopback: FeedFetch = async (url, init) => url.startsWith('https://public.example/')
    ? new Response(null, { headers: { location: `${base}/feed.xml` }, status: 302 })
    : fetch(url, init);
  routes['/feed.xml'] = (_, response) => response.writeHead(200).end(rss([1]));
  await expect(addFeedSubscription({ ...deps(), fetch: toLoopback }, { url: 'https://public.example/feed' })).rejects.toThrow(/private network/);
  expect(requests).toHaveLength(0);
});

it('sends validators, treats 304 as unchanged and only stores new posts', async () => {
  let body = rss([1, 2]);
  routes['/feed.xml'] = (request, response) => {
    if (request.headers['if-none-match'] === '"v1"' && body === rss([1, 2])) return response.writeHead(304).end();
    response.writeHead(200, { etag: body === rss([1, 2]) ? '"v1"' : '"v2"', 'last-modified': 'Mon, 07 Dec 2026 00:00:00 GMT' }).end(body);
  };
  const { subscription } = await addFeedSubscription(deps(), { url: `${base}/feed.xml` });
  expect(await refreshFeedSubscription(deps(), subscription.id)).toEqual({ error: null, inserted: 0, sourceId: subscription.id });
  expect(requests.at(-1)!.headers['if-none-match']).toBe('"v1"');
  expect(requests.at(-1)!.headers['if-modified-since']).toBe('Mon, 07 Dec 2026 00:00:00 GMT');
  body = rss([1, 2, 3]);
  expect((await refreshFeedSubscription(deps(), subscription.id)).inserted).toBe(1);
  expect(listFeedItems(sqlite)).toHaveLength(3);
});

it('backs off after server errors, honoring Retry-After, and skips the source until then', async () => {
  let failing = false;
  routes['/feed.xml'] = (_, response) => failing
    ? response.writeHead(503, { 'retry-after': '7200' }).end()
    : response.writeHead(200).end(rss([1]));
  const { subscription } = await addFeedSubscription(deps(), { url: `${base}/feed.xml` });
  failing = true;
  const result = await refreshFeedSubscription(deps(), subscription.id);
  expect(result.error).toBe('Feed server answered HTTP 503.');
  const failed = getFeedSubscription(sqlite, subscription.id)!;
  expect(failed.failureCount).toBe(1);
  expect(Date.parse(failed.nextFetchAt!) - clock).toBe(2 * 60 * 60 * 1000);
  const before = requests.length;
  expect(await refreshAllFeedSubscriptions(deps())).toEqual([]);
  expect(requests).toHaveLength(before);
  clock += 2 * 60 * 60 * 1000 + 1;
  failing = false;
  expect(await refreshAllFeedSubscriptions(deps())).toEqual([{ error: null, inserted: 0, sourceId: subscription.id }]);
  expect(getFeedSubscription(sqlite, subscription.id)!.failureCount).toBe(0);
});

it('follows up to five redirects and rejects longer chains', async () => {
  for (let hop = 0; hop < 7; hop += 1) {
    routes[`/r${hop}`] = (_, response) => response.writeHead(302, { location: `/r${hop + 1}` }).end();
  }
  routes['/r7'] = (_, response) => response.writeHead(200).end(rss([1]));
  routes['/short'] = (_, response) => response.writeHead(301, { location: '/r5' }).end();
  const ok = await requestFeed((url, init) => fetch(url, init), { allowPrivateNetwork: true, url: `${base}/short` });
  expect(ok).toMatchObject({ kind: 'ok', finalUrl: `${base}/r7` });
  await expect(requestFeed((url, init) => fetch(url, init), { allowPrivateNetwork: true, url: `${base}/r0` }))
    .rejects.toThrow(/too many times/);
});

it('stops reading feeds larger than 5 MB', async () => {
  routes['/huge.xml'] = (_, response) => {
    response.writeHead(200, { 'content-type': 'application/rss+xml' });
    const chunk = Buffer.alloc(1024 * 1024, 32);
    for (let index = 0; index < 6; index += 1) response.write(chunk);
    response.end();
  };
  await expect(requestFeed((url, init) => fetch(url, init), { allowPrivateNetwork: true, url: `${base}/huge.xml` }))
    .rejects.toThrow('Feed is larger than 5 MB.');
  expect(FEED_MAX_RESPONSE_BYTES).toBe(5 * 1024 * 1024);
});

it('falls back to following redirects when the fetch hides them, then checks where it landed', async () => {
  routes['/start'] = (_, response) => response.writeHead(302, { location: '/feed.xml' }).end();
  routes['/feed.xml'] = (_, response) => response.writeHead(200).end(rss([1]));
  const hidingFetch = async (url: string, init: RequestInit) => init.redirect === 'manual'
    ? { status: 0, type: 'opaqueredirect', headers: new Headers(), body: null } as unknown as Response
    : fetch(url, init);
  expect(await requestFeed(hidingFetch, { allowPrivateNetwork: true, url: `${base}/start` }))
    .toMatchObject({ kind: 'ok', finalUrl: `${base}/feed.xml` });
  const toLoopback = async (url: string, init: RequestInit) => init.redirect === 'manual'
    ? { status: 0, type: 'opaqueredirect', headers: new Headers(), body: null } as unknown as Response
    : fetch(`${base}/feed.xml`, init);
  await expect(requestFeed(toLoopback, { allowPrivateNetwork: false, url: 'https://public.example/feed' }))
    .rejects.toThrow(/private network/);
});

it('finds the site icon once after a fetch, stores it on the synced source and looks again only when due', async () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
  routes['/feed.xml'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss([1]));
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<link rel="icon" href="/i.png">');
  routes['/i.png'] = (_, response) => response.writeHead(200, { 'content-type': 'image/png' }).end(png);
  const iconDeps = { ...deps(), lookupIcons: true };
  const { subscription } = await addFeedSubscription(iconDeps, { url: `${base}/feed.xml` });
  await refreshFeedSubscription(iconDeps, subscription.id);
  const icon = listFeedSubscriptions(sqlite)[0]?.iconData;
  expect(icon).toBe(`data:image/png;base64,${png.toString('base64')}`);
  expect(sqlite.prepare("SELECT 1 FROM sync_object_state WHERE object_type = 'feed_source'").all().length).toBeGreaterThan(0);
  const before = requests.filter((request) => request.url === '/i.png').length;
  await refreshFeedSubscription(iconDeps, subscription.id);
  expect(requests.filter((request) => request.url === '/i.png').length).toBe(before);
  clock += 31 * 24 * 60 * 60 * 1000;
  await refreshFeedSubscription(iconDeps, subscription.id);
  expect(requests.filter((request) => request.url === '/i.png').length).toBe(before + 1);
});

it('offers the post list of a page without a feed and follows the picked one', async () => {
  let count = 3;
  routes['/news'] = (_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html' });
    response.end(`<html><head><title>Lab news</title></head><body><main>${Array.from({ length: count }, (_, index) =>
      `<article><a href="/news/item-${index}">A news post titled number ${index}</a></article>`).reverse().join('')}</main></body></html>`);
  };
  const offer = await addFeedSubscription(deps(), { url: `${base}/news` }).catch((error: unknown) => error);
  if (!(offer instanceof FeedWebPageError)) throw new Error('No list was offered.');
  expect(listFeedSubscriptions(sqlite)).toHaveLength(0);
  const added = await addFeedSubscription(deps(), { url: webListAddress(offer.webPage.url, offer.webPage.lists[0]!.shape) });
  expect(added.inserted).toBe(3);
  expect(added.subscription).toMatchObject({ autoFullText: true, title: 'Lab news' });
  count = 4;
  clock += 60 * 60 * 1000;
  expect(await refreshFeedSubscription(deps(), added.subscription.id)).toMatchObject({ error: null, inserted: 1 });
});
