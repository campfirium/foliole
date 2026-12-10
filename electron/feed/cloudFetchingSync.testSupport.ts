import { promises as fs } from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { afterEach, beforeEach } from 'vitest';

import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { emptyCloudFetchingState, type CloudFetchingState, normalizeCloudFetchingState } from '../../lib/core/feed/cloudFetchingRules.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { listFeedItems } from '../../lib/core/feed/feedStore.js';
import { insertFeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

import type { CloudFetchingDeps } from './cloudFetchingSync.js';
import type { FeedFetcherDeps } from './feedFetcher.js';
import { createFeedTestMainDatabase, setFeedTestAllowPrivateNetwork } from './feedTestDatabase.testSupport.js';

/**
 * A stand-in for the Cloud Fetching Worker and one feed origin on a local HTTP
 * server, with a fresh library per test. Tests read and steer it through `buffer`.
 */
const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');
export const WORKER_TOKEN = 'buffer-token-0123456789';
const NOW = Date.parse('2026-12-08T00:00:00.000Z');

interface StoredEntry { body: string; contentType: string; kind: string; seq: number; sourceId: string }

function freshCloudFetchingFixture() {
  return {
    acked: 0,
    base: '',
    bufferVersion: 0,
    collected: [] as [string, string[] | null][],
    entries: [] as StoredEntry[],
    entryRequests: [] as string[],
    failAcks: 0,
    /** Answers Cloudflare gives instead of the Worker, by path (e.g. `/v1/entries`): a status and a raw body. */
    edge: new Map<string, { body: string; status: number }>(),
    originItems: [] as number[],
    /** The buffer may end a page early (it stops near 4 MB); tests shrink pages to build a backlog. */
    pageCap: Number.POSITIVE_INFINITY,
    pushes: [] as { subscriptions: { id: string; url: string }[]; version: number }[],
    /** Every request in order: `entries`, `ack:<seq>`, `push` or `origin`. */
    requestLog: [] as string[],
    root: '',
    sqlite: null as unknown as import('better-sqlite3').Database,
    state: emptyCloudFetchingState('') as CloudFetchingState,
    /** What `/v1/status` reports. */
    status: { lastRunAt: '2026-12-07T23:55:00.000Z' as string | null, sourceFailures: [] as { failures: number; id: string }[], storageFull: false },
    /** Posts stored here when each acknowledgement arrived. */
    storedAtAck: [] as number[],
    unreadable: [] as { kind: string; seq: number; sourceId: string }[]
  };
}

export const buffer = freshCloudFetchingFixture();
let server: http.Server;

function rssDocument(indexes: number[]) {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Busy</title><link>https://busy.example/</link>${
    indexes.map((index) => `<item><title>Post ${index}</title><guid>post-${index}</guid><link>https://busy.example/p/${index}</link>
      <pubDate>${new Date(Date.UTC(2026, 10, 1, 0, index)).toUTCString()}</pubDate><description>Body ${index}</description></item>`).join('')
  }</channel></rss>`;
}

export function bufferPost(sourceId: string, index: number) {
  buffer.entries.push({
    body: gzipSync(Buffer.from(rssDocument([index]))).toString('base64'),
    contentType: 'text/plain; charset=utf-8', kind: 'rss', seq: buffer.entries.length + 1, sourceId
  });
}

function respond(response: http.ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

function handleCloudFetchingRequest(request: http.IncomingMessage, response: http.ServerResponse, body: string) {
  if (request.headers.authorization !== `Bearer ${WORKER_TOKEN}`) return respond(response, 401, { error: 'unauthorized' });
  const url = new URL(request.url ?? '/', buffer.base);
  const edge = buffer.edge.get(url.pathname);
  if (edge) return response.writeHead(edge.status, { 'content-type': 'text/html' }).end(edge.body);
  if (url.pathname === '/v1/status' && request.method === 'GET') {
    buffer.requestLog.push('status');
    return respond(response, 200, { failingSources: buffer.status.sourceFailures.length, protocol: 2, ...buffer.status });
  }
  if (url.pathname === '/v1/subscriptions' && request.method === 'PUT') {
    const push = JSON.parse(body) as (typeof buffer.pushes)[number];
    if (push.version <= buffer.bufferVersion) return respond(response, 409, { error: 'stale_version', version: buffer.bufferVersion });
    buffer.bufferVersion = push.version;
    buffer.pushes.push(push);
    buffer.requestLog.push('push');
    return respond(response, 200, { count: push.subscriptions.length, version: push.version });
  }
  if (url.pathname === '/v1/ack' && request.method === 'POST') {
    const { upToSeq } = JSON.parse(body) as { upToSeq: number };
    buffer.requestLog.push(`ack:${upToSeq}`);
    if (buffer.failAcks > 0) { buffer.failAcks -= 1; return respond(response, 503, { error: 'unavailable' }); }
    buffer.storedAtAck.push((buffer.sqlite.prepare('SELECT COUNT(*) AS count FROM feed.feed_items').get() as { count: number }).count);
    buffer.acked = Math.max(buffer.acked, upToSeq);
    return respond(response, 200, { cleared: 0, upToSeq });
  }
  if (url.pathname === '/v1/entries') {
    buffer.entryRequests.push(url.search);
    buffer.requestLog.push('entries');
    const after = Number(url.searchParams.get('after'));
    const limit = Math.min(Number(url.searchParams.get('limit')), buffer.pageCap);
    const page = buffer.entries.filter((entry) => entry.seq > after).slice(0, limit + 1);
    const shown = page.slice(0, limit);
    return respond(response, 200, { cursor: shown.at(-1)?.seq ?? after, entries: shown, hasMore: page.length > limit });
  }
  return respond(response, 404, { error: 'not_found' });
}

const withDatabase = async <T>(run: (db: DatabaseMigrationTarget) => T) => run(buffer.sqlite);

export function deps(token = WORKER_TOKEN): CloudFetchingDeps {
  return {
    connection: async () => ({ token, url: `${buffer.base}/buffer` }),
    fetch: (url, init) => fetch(url, init),
    loadState: (url) => normalizeCloudFetchingState(buffer.state, url),
    now: () => NOW,
    onCollected: (sourceId, itemIds) => { buffer.collected.push([sourceId, itemIds]); },
    onUnreadableEntry: ({ kind, seq, sourceId }) => { buffer.unreadable.push({ kind, seq, sourceId }); },
    process: async (input) => processFeedResponse(input),
    saveState: (next) => { buffer.state = next; },
    sidecarPath: () => path.join(buffer.root, FEED_SIDECAR_FILE_NAME),
    withDatabase
  };
}

export function fetcherDeps(): FeedFetcherDeps {
  return {
    fetch: (url, init) => fetch(url, init), now: () => NOW, process: async (input) => processFeedResponse(input),
    sidecarPath: () => path.join(buffer.root, FEED_SIDECAR_FILE_NAME), sleep: async () => undefined, withDatabase
  };
}

/** A subscription to the local origin, whose posts are `buffer.originItems`; the local-network switch goes on to reach it. */
export function subscribeOrigin(title: string) {
  setFeedTestAllowPrivateNetwork(buffer.sqlite, true);
  return insertFeedSubscription(buffer.sqlite, {
    feedUrl: `${buffer.base}/origin.xml`, localOnly: false, now: '2026-12-01T00:00:00.000Z', siteUrl: null, title
  });
}

export function subscribe(feedUrl: string, title: string) {
  return insertFeedSubscription(buffer.sqlite, { feedUrl, now: '2026-12-01T00:00:00.000Z', siteUrl: null, title });
}

export function titles(sourceId: string) {
  return listFeedItems(buffer.sqlite, { filter: 'all', limit: 500, sourceId }).map((item) => item.title).sort();
}

export function useCloudFetchingHarness() {
  beforeEach(async () => {
    Object.assign(buffer, freshCloudFetchingFixture());
    buffer.root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-cloud-fetching-sync-'));
    buffer.sqlite = new BetterSqlite3(path.join(buffer.root, 'foliole.db'));
    createFeedTestMainDatabase(buffer.sqlite);
    ensureFeedSidecar(buffer.sqlite, path.join(buffer.root, FEED_SIDECAR_FILE_NAME));
    server = http.createServer((request, response) => {
      let body = '';
      request.on('data', (chunk: Buffer) => { body += chunk.toString(); });
      request.on('end', () => {
        if (request.url === '/origin.xml') {
          buffer.requestLog.push('origin');
          response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rssDocument(buffer.originItems));
          return;
        }
        request.url = (request.url ?? '').replace(/^\/buffer/, '');
        handleCloudFetchingRequest(request, response, body);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    buffer.base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    buffer.sqlite.close();
    await fs.rm(buffer.root, { force: true, recursive: true });
  });
}
