// @vitest-environment node
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { dismissFeedGaps } from '../../lib/core/feed/feedGaps.js';
import { FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedItems, listFeedSubscriptions, removeFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

import { addFeedSubscription, type FeedFetcherDeps, refreshFeedSubscription } from './feedFetcher.js';
import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

type Handler = (request: http.IncomingMessage, response: http.ServerResponse) => void;

let root = '';
let sqlite: import('better-sqlite3').Database;
let server: http.Server;
let base = '';
let routes: Record<string, Handler> = {};
let pauses: number[] = [];
let requested: string[] = [];

function rss(title: string, items: number[], head = '') {
  return `<?xml version="1.0"?><rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel><title>${title}</title><link>https://site.example/</link>${head}${
    items.map((index) => `<item><title>${title} ${index}</title><guid>${title}-${index}</guid><link>https://site.example/${title}/${index}</link>
      <pubDate>${new Date(Date.UTC(2026, 0, 1 + index)).toUTCString()}</pubDate></item>`).join('')
  }</channel></rss>`;
}

/** Public-looking addresses (https://<name>.feeds.example/...) are served by the local test server. */
function deps(): FeedFetcherDeps {
  return {
    fetch: (url, init) => fetch(url.replace(/^https:\/\/[^/]+\.feeds\.example/, base), init),
    now: () => Date.now(),
    process: async (input) => processFeedResponse(input),
    sleep: async (ms) => {
      pauses.push(ms);
    },
    sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-gaps-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  routes = {};
  pauses = [];
  requested = [];
  server = http.createServer((request, response) => {
    requested.push(request.url ?? '');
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

/** Newest first, like most feeds, unless `order` is given as is. */
function serve(items: number[], order: 'newest-first' | 'as-given' = 'newest-first') {
  const listed = order === 'as-given' ? items : [...items].sort((left, right) => right - left);
  routes['/feed.xml'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss('Gap', listed));
}

function range(from: number, to: number) {
  return Array.from({ length: to - from + 1 }, (_, index) => from + index);
}

async function subscribe(items: number[]) {
  serve(items);
  const { subscription } = await addFeedSubscription(deps(), { url: 'https://gap.feeds.example/feed.xml' });
  return subscription.id;
}

function gapOf(sourceId: string) {
  return listFeedSubscriptions(sqlite).find((subscription) => subscription.id === sourceId)?.gap ?? null;
}

it('does not report a gap on the first fetch or when the next fetch overlaps the known posts', async () => {
  const sourceId = await subscribe(range(1, 5));
  expect(gapOf(sourceId)).toBeNull();
  serve(range(4, 8));
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
  expect(listFeedItems(sqlite, { filter: 'all', sourceId })).toHaveLength(8);
});

it('reports a gap with its span when a fetch shares no post with the known ones, until dismissed', async () => {
  const sourceId = await subscribe(range(1, 5));
  serve(range(20, 24));
  await refreshFeedSubscription(deps(), sourceId);
  const gap = gapOf(sourceId);
  expect(gap).toMatchObject({ gapFrom: new Date(Date.UTC(2026, 0, 6)).toISOString(), gapTo: new Date(Date.UTC(2026, 0, 21)).toISOString() });
  // The posts of the fetch are still stored.
  expect(listFeedItems(sqlite, { filter: 'all', sourceId })).toHaveLength(10);
  dismissFeedGaps(sqlite, sourceId);
  expect(gapOf(sourceId)).toBeNull();
});

it('is not fooled by a pinned old post that every fetch repeats', async () => {
  const sourceId = await subscribe(range(1, 5));
  serve([1, ...range(30, 33).reverse()], 'as-given');
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).not.toBeNull();
});

it('reads a feed listed oldest first from its other end', async () => {
  const sourceId = await subscribe(range(1, 5));
  serve(range(4, 8), 'as-given');
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
  serve(range(20, 24), 'as-given');
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).not.toBeNull();
});

it('cannot tell from a single-post feed and stays quiet', async () => {
  const sourceId = await subscribe([1]);
  serve([9]);
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
});

it('drops the gap with the subscription', async () => {
  const sourceId = await subscribe(range(1, 5));
  serve(range(20, 24));
  await refreshFeedSubscription(deps(), sourceId);
  removeFeedSubscription(sqlite, sourceId);
  expect((sqlite.prepare('SELECT COUNT(*) AS n FROM feed_gap_events').get() as { n: number }).n).toBe(0);
});

function newestFirst(items: number[]) {
  return [...items].sort((left, right) => right - left);
}

/** A feed split into pages of `size`, newest first, linked by `<atom:link rel="next">`. */
function servePaged(items: number[], size: number) {
  const listed = newestFirst(items);
  const pages = Math.ceil(listed.length / size);
  for (let page = 1; page <= pages; page += 1) {
    const next = page < pages ? `<atom:link rel="next" href="/feed.xml?page=${page + 1}"/>` : '';
    const body = rss('Gap', listed.slice((page - 1) * size, page * size), next);
    routes[page === 1 ? '/feed.xml' : `/feed.xml?page=${page}`] = (_, response) =>
      response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(body);
  }
}

function titles(sourceId: string) {
  return listFeedItems(sqlite, { filter: 'all', sourceId }).map((item) => item.title);
}

it('pages back through next links until it meets a known post, and then reports nothing', async () => {
  const sourceId = await subscribe(range(1, 5));
  servePaged(range(1, 20), 5);
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
  expect(titles(sourceId)).toHaveLength(20);
  expect(new Set(titles(sourceId)).size).toBe(20);
  // Page 4 holds known posts 1-5 and ends the search.
  expect(requested.filter((url) => url.startsWith('/feed.xml?page='))).toEqual(['/feed.xml?page=2', '/feed.xml?page=3', '/feed.xml?page=4']);
  expect(pauses).toEqual([2000, 2000, 2000]);
});

it('pages a WordPress feed with paged= on the subscription address', async () => {
  const sourceId = await subscribe(range(1, 5));
  const wordpress = '<generator>https://wordpress.org/?v=6.7</generator>';
  const pages = [range(16, 20), range(11, 15), range(6, 10), range(1, 5)];
  routes['/feed.xml'] = (_, response) => response.writeHead(200).end(rss('Gap', newestFirst(pages[0]!), wordpress));
  for (let page = 2; page <= pages.length; page += 1) {
    routes[`/feed.xml?paged=${page}`] = (_, response) => response.writeHead(200).end(rss('Gap', newestFirst(pages[page - 1]!), wordpress));
  }
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
  expect(titles(sourceId)).toHaveLength(20);
});

it('still reports the gap, with what it brought back, when five older pages do not reach a known post', async () => {
  const sourceId = await subscribe(range(1, 5));
  servePaged(range(1, 45), 5);
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toMatchObject({ recoveredCount: 25, gapTo: new Date(Date.UTC(2026, 0, 1 + 16)).toISOString() });
  expect(requested.filter((url) => url.startsWith('/feed.xml?page='))).toHaveLength(5);
  expect(titles(sourceId)).toHaveLength(35);
});

it('keeps the pages it read when a later page fails, and reports the gap', async () => {
  const sourceId = await subscribe(range(1, 5));
  servePaged(range(1, 20), 5);
  routes['/feed.xml?page=3'] = (_, response) => response.writeHead(500).end();
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toMatchObject({ recoveredCount: 5 });
  expect(titles(sourceId)).toHaveLength(15);
});

it('does not follow a next link to another site or back to a page already read', async () => {
  const sourceId = await subscribe(range(1, 5));
  routes['/feed.xml'] = (_, response) => response.writeHead(200)
    .end(rss('Gap', [20, 19], '<atom:link rel="next" href="https://elsewhere.example/feed.xml?page=2"/>'));
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).not.toBeNull();
  routes['/feed.xml'] = (_, response) => response.writeHead(200).end(rss('Gap', [30, 29], '<atom:link rel="next" href="/feed.xml"/>'));
  await refreshFeedSubscription(deps(), sourceId);
  expect(requested.filter((url) => url !== '/feed.xml')).toEqual([]);
});

it('shares one page allowance across a refresh round', async () => {
  const first = await subscribe(range(1, 5));
  servePaged(range(1, 45), 5);
  const budget = { pages: 3 };
  await refreshFeedSubscription(deps(), first, budget);
  expect(budget.pages).toBe(0);
  expect(requested.filter((url) => url.startsWith('/feed.xml?page='))).toHaveLength(3);
});

it('keeps every new post, without a note, when more arrive than one fetch keeps but the list still reaches known ones', async () => {
  const sourceId = await subscribe(range(1, 2));
  serve(range(2, 62));
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toBeNull();
  expect(titles(sourceId)).toHaveLength(62);
});

it('counts the gaps of the last 30 days, dismissed ones included, on the open one', async () => {
  const sourceId = await subscribe(range(1, 5));
  serve(range(20, 24));
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toMatchObject({ recentCount: 1 });
  dismissFeedGaps(sqlite, sourceId);
  serve(range(40, 44));
  await refreshFeedSubscription(deps(), sourceId);
  expect(gapOf(sourceId)).toMatchObject({ recentCount: 2 });
  sqlite.prepare("UPDATE feed_gap_events SET detected_at = '2020-01-01T00:00:00.000Z'").run();
  expect(gapOf(sourceId)).toBeNull();
});
