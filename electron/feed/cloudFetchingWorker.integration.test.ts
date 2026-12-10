// @vitest-environment node
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { processFeedResponse } from '../../lib/core/feed/processFeedResponse.js';

/**
 * Protocol test of the Cloud Fetching Worker template (docs/cloud-fetching) running
 * locally under `wrangler dev` with a local D1. Needs the Wrangler CLI on PATH
 * (or FOLIOLE_WRANGLER_BIN); skipped where it is not installed.
 */
const TEMPLATE_DIR = path.resolve(import.meta.dirname, '../../docs/cloud-fetching');
const TOKEN = 'buffer-test-token-0123456789';

function resolveWrangler() {
  if (process.env.FOLIOLE_WRANGLER_BIN) return process.env.FOLIOLE_WRANGLER_BIN;
  const found = spawnSync('which', ['wrangler'], { encoding: 'utf8' });
  return found.status === 0 ? found.stdout.trim() : null;
}

const wranglerBin = resolveWrangler();

interface CloudFetchingEntry { body: string; contentType: string | null; fetchedAt: string; kind: string; seq: number; sourceId: string }
interface EntriesPage { cursor: number; entries: CloudFetchingEntry[]; hasMore: boolean }

let root = '';
let origin: http.Server;
let originBase = '';
let worker: ChildProcess | null = null;
let workerBase = '';
let rssItems = [1, 2, 3];

function rss() {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
<title>RSS Site</title><link>${originBase}/</link>${rssItems.map((index) => `<item><title>Post ${index}</title><guid>rss-${index}</guid>
<link>${originBase}/p/${index}</link><content:encoded><![CDATA[<p>Body ${index} — ünïcode</p>]]></content:encoded></item>`).join('\n')}
</channel></rss>`;
}

const ATOM = () => `<?xml version="1.0" encoding="utf-8"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Atom Site</title>
<link href="${originBase}/atom-site"/><id>urn:atom</id>
<entry><title>Atom A</title><id>urn:a</id><link href="${originBase}/a"/><updated>2026-12-01T00:00:00Z</updated><content type="html">&lt;p&gt;A&lt;/p&gt;</content></entry>
<entry><title>Atom B</title><id>urn:b</id><link href="${originBase}/b"/><updated>2026-12-02T00:00:00Z</updated><content type="html">&lt;p&gt;B&lt;/p&gt;</content></entry>
</feed>`;

const JSON_FEED = () => JSON.stringify({
  home_page_url: `${originBase}/json-site`, items: [
    { content_html: '<p>J1</p>', id: 'j1', title: 'Json One', url: `${originBase}/j1` },
    { content_html: '<p>J2</p>', id: 'j2', title: 'Json Two', url: `${originBase}/j2` }
  ], title: 'JSON Site', version: 'https://jsonfeed.org/version/1.1'
});

/** A GBK feed: "中文" is D6D0 CEC4 in GBK. */
function gbkFeed() {
  return Buffer.concat([
    Buffer.from('<?xml version="1.0" encoding="GBK"?><rss version="2.0"><channel><title>GBK</title><link>http://gbk.test/</link><item><title>'),
    Buffer.from([0xd6, 0xd0, 0xce, 0xc4]),
    Buffer.from('</title><guid>g1</guid><description>x</description></item></channel></rss>')
  ]);
}

async function call(method: string, pathname: string, body?: unknown, token: string | null = TOKEN) {
  const response = await fetch(`${workerBase}${pathname}`, {
    body: body === undefined ? null : JSON.stringify(body),
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), 'content-type': 'application/json' },
    method
  });
  return { body: await response.json() as Record<string, unknown>, status: response.status };
}

async function entriesAfter(after: number, limit = 200) {
  return (await call('GET', `/v1/entries?after=${after}&limit=${limit}`)).body as unknown as EntriesPage;
}

function parseEntry(entry: CloudFetchingEntry) {
  return processFeedResponse({ bytes: gunzipSync(Buffer.from(entry.body, 'base64')), contentType: entry.contentType, url: `${originBase}/feed` });
}

async function waitForWorker(child: ChildProcess) {
  const deadline = Date.now() + 60_000;
  let output = '';
  child.stdout?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  child.stderr?.on('data', (chunk: Buffer) => { output += chunk.toString(); });
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`wrangler dev exited: ${output}`);
    try {
      const response = await fetch(`${workerBase}/v1/status`);
      if (response.status === 401) return;
    } catch { /* not listening yet */ }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`wrangler dev did not start: ${output}`);
}

async function freePort() {
  const probe = http.createServer();
  await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
  const { port } = probe.address() as AddressInfo;
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  return port;
}

async function assertSplitAndCursor() {
  const put = await call('PUT', '/v1/subscriptions', { subscriptions: [
    { id: 'rss', url: `${originBase}/rss` }, { id: 'atom', url: `${originBase}/atom` },
    { id: 'json', url: `${originBase}/json` }, { id: 'gbk', url: `${originBase}/gbk` }
  ], version: 1 });
  expect(put).toEqual({ body: { count: 4, version: 1 }, status: 200 });
  expect((await call('POST', '/v1/run')).body).toMatchObject({ fetched: 4, stored: 8 });

  const page = await entriesAfter(0);
  expect(page.hasMore).toBe(false);
  const bySource = (id: string) => page.entries.filter((entry) => entry.sourceId === id);
  expect(bySource('rss').map((entry) => entry.kind)).toEqual(['rss', 'rss', 'rss']);
  expect(bySource('atom').map((entry) => entry.kind)).toEqual(['atom', 'atom']);
  expect(bySource('json').map((entry) => entry.kind)).toEqual(['json', 'json']);
  expect(bySource('gbk').map((entry) => entry.kind)).toEqual(['snapshot']);

  // Every split entry is a complete one-post feed the desktop parses like a fetched feed.
  const titles = (id: string) => bySource(id).map((entry) => {
    const parsed = parseEntry(entry);
    if (parsed.kind !== 'feed') throw new Error('not a feed');
    return parsed.items.map((item) => item.title);
  });
  expect(titles('rss')).toEqual([['Post 1'], ['Post 2'], ['Post 3']]);
  expect(titles('atom')).toEqual([['Atom A'], ['Atom B']]);
  expect(titles('json')).toEqual([['Json One'], ['Json Two']]);
  expect(titles('gbk')).toEqual([['中文']]);
  const rssBody = parseEntry(bySource('rss')[0]!);
  expect(rssBody.kind === 'feed' && rssBody.items[0]!.content).toContain('ünïcode');

  // Paging returns the same entries in cursor order.
  const paged: number[] = [];
  let cursor = 0;
  for (let guard = 0; guard < 10; guard += 1) {
    const next = await entriesAfter(cursor, 3);
    paged.push(...next.entries.map((entry) => entry.seq));
    cursor = next.cursor;
    if (!next.hasMore) break;
  }
  expect(paged).toEqual(page.entries.map((entry) => entry.seq));

  // Unchanged feeds store nothing new; a new post is the only entry after the cursor.
  expect((await call('POST', '/v1/run')).body).toMatchObject({ stored: 0 });
  expect((await entriesAfter(cursor)).entries).toEqual([]);
  rssItems = [2, 3, 4];
  expect((await call('POST', '/v1/run')).body).toMatchObject({ stored: 1 });
  const fresh = await entriesAfter(cursor);
  expect(fresh.entries.map((entry) => [entry.sourceId, entry.kind])).toEqual([['rss', 'rss']]);
  const freshParsed = parseEntry(fresh.entries[0]!);
  expect(freshParsed.kind === 'feed' && freshParsed.items.map((item) => item.title)).toEqual(['Post 4']);
}

describe.skipIf(!wranglerBin)('Cloud Fetching Worker under wrangler dev', () => {
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-cloud-fetching-'));
    for (const name of ['worker.js', 'wrangler.toml']) await fs.copyFile(path.join(TEMPLATE_DIR, name), path.join(root, name));
    origin = http.createServer((request, response) => {
      if (request.url === '/rss') response.writeHead(200, { 'content-type': 'application/rss+xml' }).end(rss());
      else if (request.url === '/atom') response.writeHead(200, { 'content-type': 'application/atom+xml; charset=utf-8' }).end(ATOM());
      else if (request.url === '/json') response.writeHead(200, { 'content-type': 'application/feed+json' }).end(JSON_FEED());
      else if (request.url === '/gbk') response.writeHead(200, { 'content-type': 'application/xml' }).end(gbkFeed());
      else response.writeHead(404).end();
    });
    await new Promise<void>((resolve) => origin.listen(0, '127.0.0.1', resolve));
    originBase = `http://127.0.0.1:${(origin.address() as AddressInfo).port}`;
    const port = await freePort();
    workerBase = `http://127.0.0.1:${port}`;
    worker = spawn(wranglerBin!, ['dev', '--local', '--ip', '127.0.0.1', '--port', String(port),
      '--persist-to', path.join(root, 'state'), '--var', `CLOUD_FETCH_TOKEN:${TOKEN}`], {
      cwd: root,
      detached: true,
      env: { ...process.env, CI: '1', WRANGLER_LOG_PATH: path.join(root, 'logs'), WRANGLER_SEND_METRICS: 'false', XDG_CONFIG_HOME: path.join(root, 'config') },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    await waitForWorker(worker);
  }, 90_000);

  afterAll(async () => {
    // wrangler starts workerd as a child; stop the whole process group.
    if (worker?.pid) {
      try { process.kill(-worker.pid, 'SIGTERM'); } catch { /* already gone */ }
    }
    await new Promise<void>((resolve) => origin?.close(() => resolve()) ?? resolve());
    await fs.rm(root, { force: true, recursive: true });
  });

  it('refuses requests without the token, and reports its health with it', async () => {
    expect((await call('GET', '/v1/status', undefined, null)).status).toBe(401);
    expect((await call('GET', '/v1/status', undefined, 'wrong-token-0123456789')).status).toBe(401);
    expect((await call('GET', '/v1/status')).body).toMatchObject({ protocol: 2, sourceFailures: [], storageFull: false });
  });

  it('splits RSS, Atom and JSON Feed per post, keeps a GBK feed as a snapshot, and pages by cursor', assertSplitAndCursor, 60_000);

  it('accepts a subscription list only with a newer version and drops removed sources', async () => {
    const stale = await call('PUT', '/v1/subscriptions', { subscriptions: [], version: 1 });
    expect(stale.status).toBe(409);
    expect(stale.body).toMatchObject({ error: 'stale_version', version: 1 });
    expect((await call('PUT', '/v1/subscriptions', { subscriptions: [{ id: 'x', url: 'file:///etc/passwd' }], version: 2 })).status).toBe(400);
    const next = await call('PUT', '/v1/subscriptions', { subscriptions: [{ id: 'rss', url: `${originBase}/rss` }], version: 2 });
    expect(next.status).toBe(200);
    const remaining = await entriesAfter(0);
    expect(new Set(remaining.entries.map((entry) => entry.sourceId))).toEqual(new Set(['rss']));
    expect((await call('GET', '/v1/status')).body).toMatchObject({ sources: 1, subscriptionsVersion: 2 });
  });

  it('clears collected posts on a cumulative confirmation and does not store them again', async () => {
    const page = await entriesAfter(0);
    expect(page.entries.length).toBeGreaterThan(0);
    expect((await call('POST', '/v1/ack', { upToSeq: 'x' })).status).toBe(400);
    expect(await call('POST', '/v1/ack', { upToSeq: page.cursor })).toEqual({ body: { cleared: page.entries.length, upToSeq: page.cursor }, status: 200 });
    expect(await entriesAfter(0)).toEqual({ cursor: page.cursor, entries: [], hasMore: false });
    expect((await call('POST', '/v1/run')).body).toMatchObject({ stored: 0 });
    expect((await call('GET', '/v1/status')).body).toMatchObject({ entries: 0, protocol: 2 });
  });
});
