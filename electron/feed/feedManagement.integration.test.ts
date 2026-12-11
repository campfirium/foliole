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
import { listFeedItems, listFeedSubscriptions, removeFeedSubscription, updateFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

import { addFeedSubscription, type FeedFetcherDeps, refreshFeedSubscription } from './feedFetcher.js';
import { importFeedSubscriptions } from './feedImport.js';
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
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-manage-'));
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

it('finds the feed of a homepage that does not declare one at a common address', async () => {
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' }).end('<html><head><title>Blog</title></head></html>');
  routes['/atom.xml'] = (_, response) => response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss('Sniffed', [1, 2]));
  const { inserted, subscription } = await addFeedSubscription(deps(), { url: 'https://blog.feeds.example/' });
  expect(subscription.feedUrl).toBe('https://blog.feeds.example/atom.xml');
  expect(inserted).toBe(2);
});

it('imports OPML entries five at a time, keeps their groups and keeps the ones that fail', async () => {
  let inFlight = 0;
  let peak = 0;
  for (let index = 0; index < 8; index += 1) {
    routes[`/f${index}.xml`] = (_, response) => {
      inFlight += 1;
      peak = Math.max(peak, inFlight);
      setTimeout(() => {
        inFlight -= 1;
        response.writeHead(200).end(rss(`F${index}`, [1]));
      }, 30);
    };
  }
  routes['/broken.xml'] = (_, response) => response.writeHead(500).end();
  await addFeedSubscription(deps(), { url: 'https://x.feeds.example/f0.xml' });
  const entries = [
    ...Array.from({ length: 8 }, (_, index) => ({
      feedUrl: `https://x.feeds.example/f${index}.xml`, groupName: index % 2 ? 'Tech' : null, siteUrl: null, title: `Feed ${index}`
    })),
    { feedUrl: 'https://x.feeds.example/broken.xml', groupName: null, siteUrl: null, title: 'Broken' },
    { feedUrl: 'http://127.0.0.1/local.xml', groupName: null, siteUrl: null, title: 'Local' }
  ];
  const report = await importFeedSubscriptions(deps(), entries);
  expect(peak).toBeLessThanOrEqual(5);
  expect(peak).toBeGreaterThan(1);
  expect(report).toMatchObject({ added: 7, existing: 1, inserted: 7 });
  expect(report.failed.map((failure) => failure.title).sort()).toEqual(['Broken', 'Local']);
  // Nothing from the file is lost: failures stay listed, marked and due for a retry.
  const kept = listFeedSubscriptions(sqlite).filter((item) => item.lastError !== null);
  expect(kept.map((item) => item.title).sort()).toEqual(['Broken', 'Local']);
  expect(kept.every((item) => item.nextFetchAt !== null)).toBe(true);
  const tech = listFeedSubscriptions(sqlite).filter((item) => item.groupName === 'Tech');
  expect(tech.map((item) => item.title).sort()).toEqual(['Feed 1', 'Feed 3', 'Feed 5', 'Feed 7']);
  expect(listFeedItems(sqlite, { groupName: 'Tech' }).map((item) => item.title).sort()).toEqual(['F1 1', 'F3 1', 'F5 1', 'F7 1']);
});

it('fills a kept subscription once its site answers, finding the feed behind a web page', async () => {
  routes['/'] = (_, response) => response.writeHead(500).end();
  await importFeedSubscriptions(deps(), [{ feedUrl: 'https://s.feeds.example/', groupName: null, siteUrl: null, title: 'Site' }]);
  const [kept] = listFeedSubscriptions(sqlite);
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end('<html><head><link rel="alternate" type="application/rss+xml" href="https://s.feeds.example/a.xml"></head></html>');
  routes['/a.xml'] = (_, response) => response.writeHead(200).end(rss('A', [1, 2]));
  await expect(refreshFeedSubscription(deps(), kept!.id)).resolves.toMatchObject({ error: null, inserted: 2 });
  expect(listFeedSubscriptions(sqlite)[0]).toMatchObject({ feedUrl: 'https://s.feeds.example/a.xml', lastError: null });
});

it('follows a permanently moved address and does not add it twice', async () => {
  routes['/old.xml'] = (_, response) => response.writeHead(301, { Location: 'https://m.feeds.example/new.xml' }).end();
  routes['/new.xml'] = (_, response) => response.writeHead(200).end(rss('M', [1]));
  const { subscription } = await addFeedSubscription(deps(), { url: 'https://m.feeds.example/old.xml' });
  expect(subscription.feedUrl).toBe('https://m.feeds.example/new.xml');
  await expect(addFeedSubscription(deps(), { url: 'https://m.feeds.example/old.xml' })).resolves.toMatchObject({ created: false });
});

it('looks on the home page when a site-wide feed address is gone, but not for a category feed', async () => {
  routes['/'] = (_, response) => response.writeHead(200, { 'content-type': 'text/html' })
    .end('<html><head><link rel="alternate" type="application/rss+xml" href="https://g.feeds.example/all.xml"></head></html>');
  routes['/all.xml'] = (_, response) => response.writeHead(200).end(rss('G', [1]));
  const { subscription } = await addFeedSubscription(deps(), { url: 'https://g.feeds.example/index.xml' });
  expect(subscription.feedUrl).toBe('https://g.feeds.example/all.xml');
  await expect(addFeedSubscription(deps(), { url: 'https://g.feeds.example/tag/rust/feed.xml' })).rejects.toThrow(/HTTP 404/);
});

it('renames, regroups and unsubscribes, taking the posts of the removed source out of Feed', async () => {
  routes['/a.xml'] = (_, response) => response.writeHead(200).end(rss('A', [1, 2]));
  routes['/b.xml'] = (_, response) => response.writeHead(200).end(rss('B', [1]));
  const { subscription: a } = await addFeedSubscription(deps(), { url: 'https://a.feeds.example/a.xml' });
  await addFeedSubscription(deps(), { url: 'https://b.feeds.example/b.xml' });
  const renamed = updateFeedSubscription(sqlite, a.id, { groupName: '  News ', refreshIntervalMinutes: 60, title: 'Alpha' });
  expect(renamed).toMatchObject({ groupName: 'News', refreshIntervalMinutes: 60, title: 'Alpha' });
  expect(updateFeedSubscription(sqlite, a.id, { groupName: '' }).groupName).toBeNull();
  expect(() => updateFeedSubscription(sqlite, a.id, { refreshIntervalMinutes: -1 })).toThrow(/whole minutes/);
  removeFeedSubscription(sqlite, a.id);
  expect(listFeedSubscriptions(sqlite).map((item) => item.title)).toEqual(['B']);
  expect(listFeedItems(sqlite).map((item) => item.title)).toEqual(['B 1']);
});

it('adds nothing when a list names a feed by another spelling or by the address it left', async () => {
  const entry = (feedUrl: string) => ({ feedUrl, groupName: null, siteUrl: null, title: 'T' });
  routes['/old.xml'] = (_, response) => response.writeHead(301, { Location: 'https://r.feeds.example/new.xml' }).end();
  routes['/new.xml'] = (_, response) => response.writeHead(200).end(rss('R', [1]));
  await importFeedSubscriptions(deps(), [entry('https://r.feeds.example/old.xml')]);
  routes['/old.xml'] = (_, response) => response.writeHead(500).end();
  const again = await importFeedSubscriptions(deps(), [
    entry('https://r.feeds.example/old.xml'), entry('http://r.feeds.example/new.xml'), entry('https://r.feeds.example/new.xml/')
  ]);
  expect(again).toMatchObject({ added: 0, existing: 3, failed: [] });
  const [only, ...rest] = listFeedSubscriptions(sqlite);
  expect(rest).toEqual([]);
  // Unsubscribing forgets the old address, so the feed can be added from it again.
  removeFeedSubscription(sqlite, only!.id);
  routes['/old.xml'] = (_, response) => response.writeHead(200).end(rss('R', [1]));
  await expect(addFeedSubscription(deps(), { url: 'https://r.feeds.example/old.xml' })).resolves.toMatchObject({ created: true });
});
