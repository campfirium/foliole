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

function rss(title: string, items: number[]) {
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>${title}</title><link>https://site.example/</link>${
    items.map((index) => `<item><title>${title} ${index}</title><guid>${title}-${index}</guid><link>https://site.example/${title}/${index}</link>
      <pubDate>${new Date(Date.UTC(2026, 0, 1 + index)).toUTCString()}</pubDate></item>`).join('')
  }</channel></rss>`;
}

/** Public-looking addresses (https://<name>.feeds.example/...) are served by the local test server. */
function deps(): FeedFetcherDeps {
  return {
    fetch: (url, init) => fetch(url.replace(/^https:\/\/[^/]+\.feeds\.example/, base), init),
    now: () => Date.parse('2026-12-08T00:00:00.000Z'),
    process: async (input) => processFeedResponse(input),
    sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-gaps-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  routes = {};
  server = http.createServer((request, response) => {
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

it('counts more new posts than one fetch keeps as a gap', async () => {
  const sourceId = await subscribe(range(1, 2));
  serve(range(2, 62));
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
