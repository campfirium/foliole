// @vitest-environment node
import { promises as fs } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach, expect, it } from 'vitest';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { emptyFeedBufferState, type FeedBufferState, normalizeFeedBufferState } from '../../lib/core/feed/feedBufferRules.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedItems } from '../../lib/core/feed/feedStore.js';
import { insertFeedSubscription, updateFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

import { syncFeedBuffer, type FeedBufferDeps } from './feedBufferSync.js';
import { refreshFeedSubscription } from './feedFetcher.js';
import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');
const TOKEN = 'buffer-token-0123456789';

interface StoredEntry { body: string; contentType: string; kind: string; seq: number; sourceId: string }

let root = '';
let sqlite: import('better-sqlite3').Database;
let server: http.Server;
let base = '';
let entries: StoredEntry[] = [];
let pushes: { subscriptions: { id: string; url: string }[]; version: number }[] = [];
let bufferVersion = 0;
let entryRequests: string[] = [];
let state: FeedBufferState = emptyFeedBufferState('');
let originItems: number[] = [];

function rssDocument(indexes: number[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Busy</title><link>https://busy.example/</link>${
    indexes.map((index) => `<item><title>Post ${index}</title><guid>post-${index}</guid><link>https://busy.example/p/${index}</link>
      <pubDate>${new Date(Date.UTC(2026, 10, 1, 0, index)).toUTCString()}</pubDate><description>Body ${index}</description></item>`).join('')
  }</channel></rss>`;
}

function bufferPost(sourceId: string, index: number) {
  entries.push({
    body: gzipSync(Buffer.from(rssDocument([index]))).toString('base64'),
    contentType: 'text/plain; charset=utf-8', kind: 'rss', seq: entries.length + 1, sourceId
  });
}

function respond(response: http.ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

function handleBuffer(request: http.IncomingMessage, response: http.ServerResponse, body: string) {
  if (request.headers.authorization !== `Bearer ${TOKEN}`) return respond(response, 401, { error: 'unauthorized' });
  const url = new URL(request.url ?? '/', base);
  if (url.pathname === '/v1/subscriptions' && request.method === 'PUT') {
    const push = JSON.parse(body) as (typeof pushes)[number];
    if (push.version <= bufferVersion) return respond(response, 409, { error: 'stale_version', version: bufferVersion });
    bufferVersion = push.version;
    pushes.push(push);
    return respond(response, 200, { count: push.subscriptions.length, version: push.version });
  }
  if (url.pathname === '/v1/entries') {
    entryRequests.push(url.search);
    const after = Number(url.searchParams.get('after'));
    const limit = Number(url.searchParams.get('limit'));
    const page = entries.filter((entry) => entry.seq > after).slice(0, limit + 1);
    const shown = page.slice(0, limit);
    return respond(response, 200, { cursor: shown.at(-1)?.seq ?? after, entries: shown, hasMore: page.length > limit });
  }
  return respond(response, 404, { error: 'not_found' });
}

function deps(token = TOKEN): FeedBufferDeps {
  return {
    connection: async () => ({ token, url: `${base}/buffer` }),
    fetch: (url, init) => fetch(url, init),
    loadState: (url) => normalizeFeedBufferState(state, url),
    now: () => Date.parse('2026-12-08T00:00:00.000Z'),
    process: async (input) => processFeedResponse(input),
    saveState: (next) => { state = next; },
    sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  };
}

function subscribe(feedUrl: string, title: string) {
  return insertFeedSubscription(sqlite, { feedUrl, now: '2026-12-01T00:00:00.000Z', siteUrl: null, title });
}

function titles(sourceId: string) {
  return listFeedItems(sqlite, { filter: 'all', limit: 500, sourceId }).map((item) => item.title).sort();
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-buffer-sync-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  entries = []; pushes = []; entryRequests = []; bufferVersion = 0; originItems = [];
  state = emptyFeedBufferState('');
  server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (chunk: Buffer) => { body += chunk.toString(); });
    request.on('end', () => {
      if (request.url === '/origin.xml') {
        response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rssDocument(originItems));
        return;
      }
      request.url = (request.url ?? '').replace(/^\/buffer/, '');
      handleBuffer(request, response, body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

it('collects a whole backlog in pages, then only what arrived after the cursor', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  for (let index = 1; index <= 130; index += 1) bufferPost(busy.id, index);

  const first = await syncFeedBuffer(deps());
  expect(first).toMatchObject({ error: null, inserted: 130, received: 130, status: 'synced' });
  // More than one fetch keeps (50) and more than one page (100): every post is kept.
  expect(titles(busy.id)).toHaveLength(130);
  expect(entryRequests).toEqual(['?after=0&limit=100', '?after=100&limit=100']);
  expect(state.cursor).toBe(130);

  bufferPost(busy.id, 131);
  const second = await syncFeedBuffer(deps());
  expect(second).toMatchObject({ inserted: 1, received: 1 });
  expect(entryRequests.at(-1)).toBe('?after=130&limit=100');
  expect(titles(busy.id)).toContain('Post 131');
});

it('skips posts this computer already has, from its own fetch or an earlier collection', async () => {
  const busy = insertFeedSubscription(sqlite, {
    allowPrivateNetwork: true, feedUrl: `${base}/origin.xml`, localOnly: false, now: '2026-12-01T00:00:00.000Z', siteUrl: null, title: 'Busy'
  });
  originItems = [1, 2];
  const fetched = await refreshFeedSubscription({
    fetch: (url, init) => fetch(url, init), now: () => Date.parse('2026-12-08T00:00:00.000Z'),
    process: async (input) => processFeedResponse(input), sidecarPath: () => path.join(root, FEED_SIDECAR_FILE_NAME),
    withDatabase: async <T>(run: (db: DatabaseMigrationTarget) => T) => run(sqlite)
  }, busy.id);
  expect(fetched).toMatchObject({ error: null, inserted: 2 });
  for (const index of [1, 2, 3]) bufferPost(busy.id, index);

  expect(await syncFeedBuffer(deps())).toMatchObject({ inserted: 1, received: 3 });
  expect(titles(busy.id)).toEqual(['Post 1', 'Post 2', 'Post 3']);

  // Losing the cursor (e.g. a restored backup) collects everything again without duplicates.
  state = { ...state, cursor: 0 };
  expect(await syncFeedBuffer(deps())).toMatchObject({ inserted: 0, received: 3 });
  expect(titles(busy.id)).toEqual(['Post 1', 'Post 2', 'Post 3']);
});

it('sends only subscriptions not kept on this computer, once per change, and recovers a stale version', async () => {
  const open = subscribe('https://open.example/feed', 'Open');
  const secret = subscribe('https://private.example/feed?token=abc', 'Private');
  expect(secret.localOnly).toBe(true);
  bufferPost(open.id, 1);
  bufferPost(secret.id, 2);

  expect(await syncFeedBuffer(deps())).toMatchObject({ inserted: 1, received: 2 });
  expect(pushes.map((push) => push.subscriptions)).toEqual([[{ id: open.id, url: 'https://open.example/feed' }]]);
  expect(titles(secret.id)).toEqual([]);

  await syncFeedBuffer(deps());
  expect(pushes).toHaveLength(1);

  // The buffer already holds a newer list (state lost): the push retries above its version.
  bufferVersion = Date.parse('2030-01-01T00:00:00.000Z');
  updateFeedSubscription(sqlite, secret.id, { localOnly: false });
  expect(await syncFeedBuffer(deps())).toMatchObject({ status: 'synced' });
  expect(pushes.at(-1)).toMatchObject({ version: bufferVersion });
  expect(pushes.at(-1)!.subscriptions.map((entry) => entry.id).sort()).toEqual([open.id, secret.id].sort());
});

it('reports a refused token and keeps the cursor', async () => {
  const busy = subscribe('https://busy.example/feed', 'Busy');
  bufferPost(busy.id, 1);
  const failed = await syncFeedBuffer(deps('wrong-token-000000000'));
  expect(failed).toMatchObject({ error: 'The buffer refused the token.', inserted: 0, status: 'failed' });
  expect(state).toMatchObject({ cursor: 0, lastError: 'The buffer refused the token.' });
  expect(titles(busy.id)).toEqual([]);
});
