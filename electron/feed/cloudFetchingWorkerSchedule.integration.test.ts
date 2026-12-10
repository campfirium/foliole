// @vitest-environment node
import { randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { callWorker, loadWorker, type WorkerModule } from './cloudFetchingWorker.testSupport.js';

/**
 * How the Cloud Fetching Worker paces its fetches and stays inside the free
 * plan's per-run limits (12 sources, 45 D1 queries, 48 outgoing requests).
 */
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const T0 = Date.parse('2026-06-01T00:00:00.000Z');

let sqlite: Awaited<ReturnType<typeof loadWorker>>['sqlite'];
let env: Awaited<ReturnType<typeof loadWorker>>['env'];
let worker: WorkerModule;
let origin: http.Server;
let originBase = '';
/** Origin requests in order, by path. */
let requested: string[] = [];
/** Path → answer; a feed body, or a full response. */
let routes = new Map<string, string | { body?: string; headers?: Record<string, string>; status: number }>();

const item = (key: string, at?: number, extra = '') =>
  `<item><title>${key}</title><guid>${key}</guid>${at === undefined ? '' : `<pubDate>${new Date(at).toUTCString()}</pubDate>`}${extra}</item>`;
const rss = (items: string[]) => `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>S</title>${items.join('')}</channel></rss>`;

const call = (method: string, pathname: string, body?: unknown) => callWorker(worker, env, method, pathname, body);

async function subscribe(paths: string[]) {
  const subscriptions = paths.map((name) => ({ id: name, url: `${originBase}/${name}` }));
  expect((await call('PUT', '/v1/subscriptions', { subscriptions, version: Date.now() })).status).toBe(200);
}

function source(id: string) {
  return sqlite.prepare('SELECT * FROM sources WHERE id = ?').get(id) as {
    due_ms: number; etag: string | null; failures: number; interval_ms: number; last_error: string | null; last_fetch_ms: number;
  };
}

const storedCount = () => (sqlite.prepare('SELECT COUNT(*) AS count FROM entries').get() as { count: number }).count;
const insertedRows = () => env.DB.usage.statements.filter((sql) => sql.startsWith('INSERT OR IGNORE INTO entries'))
  .reduce((sum, sql) => sum + (sql.match(/\(\?, \?, \?, \?, \?, \?\)/g) ?? []).length, 0);

beforeEach(async () => {
  ({ env, sqlite, worker } = await loadWorker());
  requested = [];
  routes = new Map();
  origin = http.createServer((request, response) => {
    const name = (request.url ?? '/').slice(1);
    requested.push(name);
    const route = routes.get(name);
    if (route === undefined) return void response.writeHead(404).end();
    if (typeof route === 'string') return void response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(route);
    const etag = route.headers?.etag;
    if (etag && request.headers['if-none-match'] === etag) return void response.writeHead(304).end();
    response.writeHead(route.status, { 'content-type': 'application/rss+xml', ...route.headers }).end(route.body ?? '');
  });
  await new Promise<void>((resolve) => origin.listen(0, '127.0.0.1', resolve));
  originBase = `http://127.0.0.1:${(origin.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve) => origin.close(() => resolve()));
  sqlite.close();
});

describe('intervals', () => {
  it('fetches about twice per span its list covers, between 5 minutes and 6 hours', () => {
    const every = (count: number, gap: number) => Array.from({ length: count }, (_, index) => T0 - index * gap);
    expect(worker.feedInterval({ dates: every(10, 2 * MINUTE), listLength: 10, newCount: 0, previous: null })).toBe(10 * MINUTE);
    expect(worker.feedInterval({ dates: every(20, HOUR), listLength: 20, newCount: 0, previous: null })).toBe(6 * HOUR);
    expect(worker.feedInterval({ dates: every(10, 10 * 1000), listLength: 10, newCount: 0, previous: null })).toBe(5 * MINUTE);
    // No dates: 30 minutes for a new source, otherwise what it had.
    expect(worker.feedInterval({ dates: [null, null], listLength: 2, newCount: 0, previous: null })).toBe(30 * MINUTE);
    expect(worker.feedInterval({ dates: [], listLength: 5, newCount: 0, previous: 2 * HOUR })).toBe(2 * HOUR);
  });

  it('halves at once when new posts reach 40% of the list, but not on the first fetch', () => {
    const dates = Array.from({ length: 10 }, (_, index) => T0 - index * 12 * MINUTE);
    expect(worker.feedInterval({ dates, listLength: 10, newCount: 4, previous: HOUR })).toBe(30 * MINUTE);
    expect(worker.feedInterval({ dates, listLength: 10, newCount: 3, previous: HOUR })).toBe(HOUR);
    expect(worker.feedInterval({ dates, listLength: 10, newCount: 10, previous: null })).toBe(HOUR);
  });

  it('speeds a snapshot feed up after a change and slows it while it stays the same; backs off after failures', () => {
    expect(worker.snapshotInterval(null, true)).toBe(15 * MINUTE);
    expect(worker.snapshotInterval(HOUR, false)).toBe(90 * MINUTE);
    expect(worker.snapshotInterval(6 * HOUR, false)).toBe(6 * HOUR);
    expect(worker.failureDelay(30 * MINUTE, 1, null)).toBe(30 * MINUTE);
    expect(worker.failureDelay(30 * MINUTE, 3, null)).toBe(2 * HOUR);
    expect(worker.failureDelay(30 * MINUTE, 12, null)).toBe(24 * HOUR);
    expect(worker.failureDelay(30 * MINUTE, 1, 3 * HOUR)).toBe(3 * HOUR);
  });
});

it('fetches at most 12 sources a round, new ones first, then by how overdue each is against its own interval', async () => {
  const names = Array.from({ length: 40 }, (_, index) => `s${String(index).padStart(2, '0')}`);
  for (const name of names) routes.set(name, rss([item(`${name}-1`)]));
  await subscribe(names);
  for (let round = 0; round < 4; round += 1) {
    requested = [];
    const result = await worker.runCloudFetching(env, T0 + round * 5 * MINUTE);
    expect(result.fetched).toBe(round < 3 ? 12 : 4);
    expect(result.queries).toBeLessThanOrEqual(45);
  }
  expect(storedCount()).toBe(40);
  expect((await worker.runCloudFetching(env, T0 + 20 * MINUTE)).fetched).toBe(0);

  // Overdue ratio: s01 2× its 10 minutes, s02 3× its 6 hours, s03 2.5× its 10 minutes.
  const set = sqlite.prepare('UPDATE sources SET last_fetch_ms = ?, interval_ms = ?, due_ms = ? WHERE id = ?');
  const now = T0 + 24 * HOUR;
  set.run(now - 20 * MINUTE, 10 * MINUTE, now - 10 * MINUTE, 's01');
  set.run(now - 18 * HOUR, 6 * HOUR, now - 12 * HOUR, 's02');
  set.run(now - 25 * MINUTE, 10 * MINUTE, now - 15 * MINUTE, 's03');
  sqlite.prepare('UPDATE sources SET due_ms = ? WHERE id NOT IN (?, ?, ?)').run(now + HOUR, 's01', 's02', 's03');
  requested = [];
  await worker.runCloudFetching(env, now);
  expect(requested).toEqual(['s02', 's03', 's01']);
});

it('stays within 45 queries a round however much is new, and stores the rest in the next round', async () => {
  const names = Array.from({ length: 12 }, (_, index) => `big${index}`);
  for (const name of names) routes.set(name, rss(Array.from({ length: 40 }, (_, index) => item(`${name}-${index}`, T0 - index * HOUR))));
  await subscribe(names);
  let rounds = 0;
  while (storedCount() < 480 && rounds < 10) {
    const before = env.DB.usage.queries;
    const result = await worker.runCloudFetching(env, T0 + rounds * 5 * MINUTE);
    expect(result.queries).toBeLessThanOrEqual(45);
    expect(env.DB.usage.queries - before).toBe(result.queries);
    rounds += 1;
  }
  expect(storedCount()).toBe(480);
  expect(rounds).toBeGreaterThan(1);
});

it('compresses and writes only new posts, and a 304 costs one query', async () => {
  routes.set('tag', { body: rss([item('a', T0), item('b', T0 - HOUR)]), headers: { etag: '"v1"' }, status: 200 });
  await subscribe(['tag']);
  await worker.runCloudFetching(env, T0);
  expect(insertedRows()).toBe(2);

  env.DB.usage.statements = [];
  const unchanged = await worker.runCloudFetching(env, T0 + HOUR, { everySource: true });
  // Pick, schedule update, and the two-statement run record.
  expect(unchanged).toMatchObject({ fetched: 1, queries: 4, stored: 0 });
  expect(source('tag').etag).toBe('"v1"');

  routes.set('tag', { body: rss([item('c', T0 + HOUR), item('a', T0), item('b', T0 - HOUR)]), headers: { etag: '"v2"' }, status: 200 });
  env.DB.usage.statements = [];
  expect(await worker.runCloudFetching(env, T0 + 2 * HOUR, { everySource: true })).toMatchObject({ stored: 1 });
  expect(insertedRows()).toBe(1);
});

it('leaves out a post too large for a row, reports the source and keeps the rest', async () => {
  const huge = randomBytes(2_600_000).toString('base64');
  routes.set('huge', rss([item('small', T0), item('large', T0 - HOUR, `<description>${huge}</description>`)]));
  await subscribe(['huge']);
  expect(await worker.runCloudFetching(env, T0)).toMatchObject({ stored: 1 });
  expect(sqlite.prepare('SELECT entry_key FROM entries').all()).toEqual([{ entry_key: 'small' }]);
  expect(source('huge')).toMatchObject({ etag: null, failures: 1, last_error: expect.stringContaining('1.8 MB') });
  expect((await call('GET', '/v1/status')).body).toMatchObject({ failingSources: 1, sourceFailures: [{ failures: 1, id: 'huge' }] });
}, 30_000);

it('stores nothing new near the database size limit, and says so', async () => {
  routes.set('feed', rss([item('a', T0)]));
  await subscribe(['feed']);
  env.DB.usage.sizeAfter = 400 * 1024 * 1024;
  expect(await worker.runCloudFetching(env, T0)).toMatchObject({ fetched: 0, storageFull: true, stored: 0 });
  expect(requested).toEqual([]);
  expect((await call('GET', '/v1/status')).body).toMatchObject({ storageFull: true });
  env.DB.usage.sizeAfter = 10 * 1024 * 1024;
  expect(await worker.runCloudFetching(env, T0 + 5 * MINUTE)).toMatchObject({ fetched: 1, storageFull: false, stored: 1 });
  expect((await call('GET', '/v1/status')).body).toMatchObject({ storageFull: false });
});

it('honors Retry-After, and counts every redirect as a request', async () => {
  routes.set('busy', { headers: { 'retry-after': '7200' }, status: 429 });
  routes.set('loop', { headers: { location: `${originBase}/loop` }, status: 302 });
  await subscribe(['busy', 'loop']);
  await worker.runCloudFetching(env, T0);
  expect(source('busy')).toMatchObject({ due_ms: T0 + 2 * HOUR, failures: 1, last_error: 'Feed server answered HTTP 429.' });
  expect(source('loop')).toMatchObject({ failures: 1, last_error: 'Too many redirects.' });
  // The first request and three redirects.
  expect(requested.filter((name) => name === 'loop')).toHaveLength(4);
});
