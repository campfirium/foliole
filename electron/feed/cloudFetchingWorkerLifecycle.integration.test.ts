// @vitest-environment node
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { callWorker, loadWorker, type WorkerModule } from './cloudFetchingWorker.testSupport.js';

/**
 * Lifecycle of what the Cloud Fetching Worker template (docs/cloud-fetching) keeps:
 * confirmed posts lose their text but keep their key, unconfirmed ones and
 * keys go after a year, a new source's first fetch is kept, and a feed it
 * cannot split cleanly is kept whole. The wire protocol under real
 * `wrangler dev` is covered by cloudFetchingWorker.integration.test.ts.
 */
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.parse('2026-01-01T00:00:00.000Z');

let sqlite: Awaited<ReturnType<typeof loadWorker>>['sqlite'];
let env: Awaited<ReturnType<typeof loadWorker>>['env'];
let worker: WorkerModule;
let origin: http.Server;
let originBase = '';
let originUp = true;
let items = [1, 2, 3];

const rss = (body: string) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Site</title><link>${originBase}/</link>${body}</channel></rss>`;
const item = (index: number) => `<item><title>Post ${index}</title><guid>post-${index}</guid><link>${originBase}/p/${index}</link></item>`;

const call = (method: string, pathname: string, body?: unknown) => callWorker(worker, env, method, pathname, body);

function rows() {
  return sqlite.prepare('SELECT seq, entry_key AS key, expired, length(body) AS size FROM entries ORDER BY seq').all() as
    { expired: number; key: string; seq: number; size: number }[];
}

beforeEach(async () => {
  ({ env, sqlite, worker } = await loadWorker());
  originUp = true;
  items = [1, 2, 3];
  origin = http.createServer((_request, response) => {
    if (!originUp) return void response.writeHead(503).end();
    response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss(items.map(item).join('')));
  });
  await new Promise<void>((resolve) => origin.listen(0, '127.0.0.1', resolve));
  originBase = `http://127.0.0.1:${(origin.address() as AddressInfo).port}`;
  expect((await call('PUT', '/v1/subscriptions', { subscriptions: [{ id: 'site', url: `${originBase}/feed` }], version: 1 })).status).toBe(200);
});

afterEach(async () => {
  await new Promise<void>((resolve) => origin.close(() => resolve()));
  sqlite.close();
});

it('keeps every post of a new source\'s first fetch', async () => {
  expect(await worker.runCloudFetching(env, T0)).toMatchObject({ fetched: 1, storageFull: false, stored: 3 });
  expect(rows().map((row) => row.key)).toEqual(['post-1', 'post-2', 'post-3']);
});

it('clears confirmed posts but keeps their keys, so they are not stored again', async () => {
  await worker.runCloudFetching(env, T0);
  expect(await call('POST', '/v1/ack', { upToSeq: 2 })).toEqual({ body: { cleared: 2, upToSeq: 2 }, status: 200 });
  expect(rows()).toEqual([
    { expired: 1, key: 'post-1', seq: 1, size: 0 },
    { expired: 1, key: 'post-2', seq: 2, size: 0 },
    expect.objectContaining({ expired: 0, key: 'post-3', seq: 3 })
  ]);
  // Cumulative: a repeated or older confirmation changes nothing.
  expect((await call('POST', '/v1/ack', { upToSeq: 1 })).body).toEqual({ cleared: 0, upToSeq: 1 });
  expect((await call('POST', '/v1/ack', { upToSeq: -1 })).status).toBe(400);

  const page = (await call('GET', '/v1/entries?after=0')).body as { cursor: number; entries: { seq: number }[] };
  expect(page.entries.map((entry) => entry.seq)).toEqual([3]);
  expect(page.cursor).toBe(3);
  expect(await worker.runCloudFetching(env, T0 + DAY, { everySource: true })).toMatchObject({ fetched: 1, stored: 0 });
  expect((await call('GET', '/v1/status')).body).toMatchObject({ entries: 1, protocol: 2 });
});

it('keeps unconfirmed posts for a year, then forgets them and every key', async () => {
  await worker.runCloudFetching(env, T0);
  await call('POST', '/v1/ack', { upToSeq: 1 });
  expect(await worker.cleanupCloudFetching(env, T0 + 364 * DAY)).toEqual({ removed: 0 });
  expect(rows().map((row) => [row.key, row.expired])).toEqual([['post-1', 1], ['post-2', 0], ['post-3', 0]]);
  // A fetch round never cleans up; the daily trigger does.
  originUp = false;
  await worker.runCloudFetching(env, T0 + 366 * DAY, { everySource: true });
  expect(rows()).toHaveLength(3);
  const pending: Promise<unknown>[] = [];
  vi.useFakeTimers({ now: T0 + 366 * DAY, toFake: ['Date'] });
  await worker.default.scheduled({ cron: '17 3 * * *' }, env, { waitUntil: (work) => { pending.push(work); } });
  await Promise.all(pending);
  vi.useRealTimers();
  expect(rows()).toEqual([]);
});

it('keeps a feed with nested or unclosed posts whole instead of cutting it wrong', async () => {
  const encode = (text: string) => new TextEncoder().encode(text);
  expect(await worker.splitFeed(encode(rss(item(1) + item(2))), 'application/rss+xml')).toMatchObject({ format: 'rss' });
  expect(await worker.splitFeed(encode(rss(`<item><title>Outer</title><item><title>Inner</title></item></item>`)), 'application/rss+xml')).toBeNull();
  expect(await worker.splitFeed(encode(rss(`${item(1)}<item><title>Unclosed</title>`)), 'application/rss+xml')).toBeNull();
  expect(await worker.splitFeed(encode(`<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><entry><id>a</id><entry><id>b</id></entry></entry></feed>`), null)).toBeNull();

  items = [];
  origin.removeAllListeners('request');
  origin.on('request', (_request, response) => {
    response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss(`<item><title>Outer</title><item><title>Inner</title></item></item>`));
  });
  expect(await worker.runCloudFetching(env, T0)).toMatchObject({ stored: 1 });
  expect(rows().map((row) => row.key)).toEqual([expect.stringMatching(/^snapshot:/)]);
});
