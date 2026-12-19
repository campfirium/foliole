// @vitest-environment node
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  getFeedItem,
  getFeedSubscription,
  ingestFeedItems,
  insertFeedSubscription,
  listFeedAutoFullTextCandidates,
  replaceFeedItemWithFullText,
  updateFeedSubscription
} from '../../lib/core/feed/feedStore.js';
import { migrateFeedSubscriptionFullText } from '../../lib/core/feed/feedSubscriptionSchema.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

import { extractFeedArticle } from './feedArticleExtract.js';
import { fetchFeedItemFullText, type FeedFullTextDeps, resolveFeedFullTextTarget, runFeedFullTextJob } from './feedFullText.js';
import { createFeedTestMainDatabase, setFeedTestAllowPrivateNetwork } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

const PARAGRAPH = 'A summary feed only carries the opening line, so the reader asks for the page and gets every paragraph. ';

let root = '';
let sqlite: import('better-sqlite3').Database;
let server: http.Server;
let base = '';
let pages: Record<string, { body: string; headers?: Record<string, string>; status?: number }> = {};
let requests: http.IncomingHttpHeaders[] = [];

function deps(): FeedFullTextDeps {
  return {
    extract: async (input) => extractFeedArticle(input),
    fetch: (url, init) => fetch(url, init),
    now: () => Date.parse('2026-12-08T00:00:00.000Z'),
    readRules: async () => [],
    sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  };
}

/** One subscription fetched by this computer, holding one summary-only post per path. */
function subscribe(paths: string[]) {
  setFeedTestAllowPrivateNetwork(sqlite, true);
  const source = insertFeedSubscription(sqlite, { feedUrl: `${base}/feed`, siteUrl: base, title: 'Local' });
  const feed = processFeedResponse({
    bytes: new TextEncoder().encode(`<rss version="2.0"><channel><title>Local</title>${paths.map((page, index) =>
      `<item><guid>${index}</guid><title>Post ${index}</title><link>${base}${page}</link>
        <description>A summary feed only carries the opening line…</description></item>`).join('')}</channel></rss>`),
    contentType: 'application/rss+xml',
    url: `${base}/feed`
  });
  if (feed.kind !== 'feed') throw new Error('expected a feed');
  const ids = ingestFeedItems(sqlite, { firstFetch: true, items: feed.items, siteName: 'Local', sourceId: source.id });
  // Newest first; these posts are undated, so feed order holds.
  return Object.assign(ids, { sourceId: source.id });
}

const ARTICLE = `<html><body><article><p>${'A summary feed only carries the opening line, so the reader asks for the page. '.repeat(10)}</p></article></body></html>`;

function syncState(itemId: string) {
  return sqlite.prepare("SELECT sync_dirty, updated_at FROM sync_object_state WHERE object_type = 'feed_item' AND object_id = ?").get(itemId) as
    { sync_dirty: number; updated_at: string } | undefined;
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-full-text-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  pages = {};
  requests = [];
  server = http.createServer((request, response) => {
    requests.push(request.headers);
    const page = pages[request.url ?? ''];
    if (!page) return void response.writeHead(404).end();
    response.writeHead(page.status ?? 200, { 'content-type': 'text/html; charset=utf-8', ...page.headers }).end(page.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

it('replaces a summary with the longer article from its page and records the post for sync', async () => {
  const [id] = subscribe(['/posts/1']);
  pages['/posts/1'] = { body: `<html><head><title>Post 0</title></head><body><nav>Home · Archive</nav>
    <article><p>${PARAGRAPH.repeat(5)}</p><p>${PARAGRAPH.repeat(5)}</p></article></body></html>` };
  const before = getFeedItem(sqlite, id!)!;
  expect(before.contentKind).toBe('summary');
  sqlite.prepare("UPDATE sync_object_state SET sync_dirty = 0 WHERE object_type = 'feed_item'").run();

  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: id!, manual: true }))
    .resolves.toEqual({ kind: 'done', result: { message: null, status: 'updated' } });

  const after = getFeedItem(sqlite, id!)!;
  expect(after).toMatchObject({ contentKind: 'full', updatedAt: '2026-12-08T00:00:00.000Z' });
  expect(after.wordCount).toBeGreaterThan(before.wordCount * 10);
  expect(after.content).toContain(PARAGRAPH.trim().slice(0, 40));
  expect(after.content).not.toContain('Archive');
  expect(syncState(id!)).toMatchObject({ sync_dirty: 1 });
  // Asked like a browser asks for a page, without cookies or a referrer.
  expect(requests[0]).toMatchObject({ accept: expect.stringContaining('text/html') });
  expect(requests[0]!.cookie).toBeUndefined();
  expect(requests[0]!.referer).toBeUndefined();
});

it('keeps the post when its page has no more text than it already has', async () => {
  const [id] = subscribe(['/posts/short']);
  pages['/posts/short'] = { body: `<html><body><article><p>${PARAGRAPH.repeat(3)}</p></article></body></html>` };
  // The feed already carried a long body for this post.
  sqlite.prepare('UPDATE feed.feed_items SET word_count = 5000 WHERE id = ?').run(id);
  const before = getFeedItem(sqlite, id!)!;
  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: id!, manual: true }))
    .resolves.toEqual({ kind: 'done', result: { message: null, status: 'not_longer' } });
  expect(getFeedItem(sqlite, id!)).toEqual(before);
});

it('tells a refused or verification page apart from other failures', async () => {
  const [refused, checked, missing] = subscribe(['/refused', '/checked', '/missing']);
  pages['/refused'] = { body: 'no', status: 403 };
  pages['/checked'] = { body: '<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>' };
  for (const [id, status] of [[refused, 'blocked'], [checked, 'blocked'], [missing, 'failed']] as const) {
    const target = await resolveFeedFullTextTarget(deps(), id!);
    if ('status' in target) throw new Error('expected a target');
    expect((await fetchFeedItemFullText(deps(), target)).result.status).toBe(status);
    expect(getFeedItem(sqlite, id!)!.contentKind).toBe('summary');
  }
});

it('passes HTTP 429 and its Retry-After to the queue', async () => {
  const [id] = subscribe(['/busy']);
  pages['/busy'] = { body: 'slow down', headers: { 'retry-after': '90' }, status: 429 };
  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: id!, manual: true }))
    .resolves.toMatchObject({ kind: 'rate-limited', result: { status: 'rate_limited' }, retryAfterMs: 90_000 });
});

it('does not let an internet feed link full text into the local network, even with the switch on', async () => {
  setFeedTestAllowPrivateNetwork(sqlite, true);
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://public.example/feed', siteUrl: null, title: 'Public' });
  const [id] = ingestFeedItems(sqlite, { firstFetch: true, siteName: 'Public', sourceId: source.id, items: [{
    author: null, content: 'A summary.', contentKind: 'summary', dedupKey: 'guid:lan', imageUrl: null, publishedAt: null,
    summary: 'A summary.', title: 'Points home', updatedAt: null, url: `${base}/posts/1`, wordCount: 2
  }] });
  pages['/posts/1'] = { body: `<html><body><article><p>${PARAGRAPH.repeat(10)}</p></article></body></html>` };
  const target = await resolveFeedFullTextTarget(deps(), id!);
  expect(target).toMatchObject({ allowPrivateNetwork: false });
  if ('status' in target) throw new Error('expected a target');
  expect((await fetchFeedItemFullText(deps(), target)).result).toMatchObject({ status: 'failed', message: expect.stringMatching(/private network/) });
  expect(requests).toEqual([]);
});

it('leaves posts of a subscription another computer fetches alone', async () => {
  const [id] = subscribe(['/posts/1']);
  sqlite.prepare('DELETE FROM main.feed_subscriptions').run();
  await expect(resolveFeedFullTextTarget(deps(), id!)).resolves.toEqual({ message: null, status: 'not_fetcher' });
  expect(requests).toEqual([]);
});

it('adds the automatic full-text columns to libraries created before them', () => {
  const old = new BetterSqlite3(':memory:');
  try {
    old.exec(`CREATE TABLE feed_subscriptions (id TEXT PRIMARY KEY, feed_url TEXT NOT NULL, title TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`);
    old.exec("INSERT INTO feed_subscriptions VALUES ('s', 'https://x.example/feed', 'X', 'now', 'now')");
    migrateFeedSubscriptionFullText(old);
    migrateFeedSubscriptionFullText(old);
    expect(old.prepare('SELECT auto_full_text, full_text_blocked_count FROM feed_subscriptions').get())
      .toEqual({ auto_full_text: 0, full_text_blocked_count: 0 });
  } finally {
    old.close();
  }
});

it('fetches automatically only for subscriptions that turned it on', async () => {
  const ids = subscribe(['/posts/1']);
  pages['/posts/1'] = { body: ARTICLE };
  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: ids[0]!, manual: false }))
    .resolves.toMatchObject({ result: { status: 'failed' } });
  expect(requests).toEqual([]);
  updateFeedSubscription(sqlite, ids.sourceId, { autoFullText: true });
  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: ids[0]!, manual: false }))
    .resolves.toMatchObject({ result: { status: 'updated' } });
});

it('picks the newest ten summary-only posts for automatic full text', () => {
  const ids = subscribe(Array.from({ length: 14 }, (_, index) => `/posts/${index}`));
  replaceFeedItemWithFullText(sqlite, { content: 'full', itemId: ids[1]!, wordCount: 900 });
  // Just fetched, newest first: the full post is skipped and the four oldest wait until opened.
  expect(listFeedAutoFullTextCandidates(sqlite, ids.sourceId, ids)).toEqual([ids[0], ...ids.slice(2, 11)]);
  expect(listFeedAutoFullTextCandidates(sqlite, ids.sourceId, [])).toEqual([]);
  expect(listFeedAutoFullTextCandidates(sqlite, ids.sourceId)).toHaveLength(10);
});

it('pauses automatic full text after the site refuses twice in a row, while fetching by hand still works', async () => {
  const ids = subscribe(['/a', '/b', '/c', '/d', '/e']);
  updateFeedSubscription(sqlite, ids.sourceId, { autoFullText: true });
  pages['/a'] = { body: 'no', status: 403 };
  pages['/b'] = { body: ARTICLE };
  pages['/c'] = { body: '<html><head><title>Just a moment...</title></head><body>Checking your browser</body></html>' };
  pages['/d'] = { body: 'no', status: 403 };
  pages['/e'] = { body: ARTICLE };
  const auto = (id: string) => runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: id, manual: false });

  // An article between two refusals starts the count again.
  await auto(ids[0]!);
  await auto(ids[1]!);
  await auto(ids[2]!);
  expect(getFeedSubscription(sqlite, ids.sourceId)).toMatchObject({ autoFullText: true, autoFullTextPaused: false });
  await expect(auto(ids[3]!)).resolves.toMatchObject({ result: { status: 'blocked' } });
  expect(getFeedSubscription(sqlite, ids.sourceId)).toMatchObject({ autoFullText: true, autoFullTextPaused: true });

  const asked = requests.length;
  await expect(auto(ids[4]!)).resolves.toMatchObject({ result: { status: 'failed' } });
  expect(requests).toHaveLength(asked);
  expect(listFeedAutoFullTextCandidates(sqlite, ids.sourceId)).toContain(ids[4]);
  // By hand it still fetches, and the pause holds until turned on again.
  await expect(runFeedFullTextJob(deps(), { host: '127.0.0.1', itemId: ids[4]!, manual: true }))
    .resolves.toMatchObject({ result: { status: 'updated' } });
  expect(getFeedSubscription(sqlite, ids.sourceId)).toMatchObject({ autoFullTextPaused: true });
  updateFeedSubscription(sqlite, ids.sourceId, { autoFullText: true });
  expect(getFeedSubscription(sqlite, ids.sourceId)).toMatchObject({ autoFullTextPaused: false });
});
