// @vitest-environment node
import { promises as fs } from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import { buildAgentCliBody } from '../../scripts/agent-control/foliole-agent-arguments.mjs';
import {
  closeAgentControlTestServer, readAgentControlTestResponseJson, startAgentControlTestServer
} from '../agentControl/agentControlTestServer.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { keepClippedWebPage, readClippedWebPage, releaseClippedWebPages } from './clippedWebPages.js';
import { runWebLinkImport } from './webLinkImport.js';
import { releaseInspectedWebPage } from './webLinkInspect.js';

const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Reading | Blog</title><style>.x{}</style></head><body>
  <article><h1>Promoted</h1><p>${TEXT.repeat(8)}</p></article>
  <div class="entry" id="post"><h1>Short entry</h1><p>Entry <b>body</b>.</p><p class="share">Share this</p>
  <script>track()</script></div></body></html>`;
const FINAL_URL = 'https://blog.example/a/1';

let endpoint = '';
let pageFetch: ReturnType<typeof vi.fn<(url: string) => Promise<Response>>>;
let server: http.Server;
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-web-inspect-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  ({ endpoint, server } = await startAgentControlTestServer());
  pageFetch = vi.fn(async (url: string) => url === FINAL_URL
    ? new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } })
    : new Response(null, { headers: { location: FINAL_URL }, status: 302 }));
  const real = globalThis.fetch;
  vi.stubGlobal('fetch', (input: string, init?: RequestInit) => input.startsWith(endpoint) ? real(input, init) : pageFetch(input));
});

afterEach(async () => {
  vi.unstubAllGlobals();
  releaseInspectedWebPage();
  releaseClippedWebPages();
  await closeAgentControlTestServer(server);
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function command(name: string, flags: Record<string, string> = {}) {
  const built = buildAgentCliBody(`web-capture/${name}`, flags) as { body: unknown; ok: boolean };
  const response = await fetch(`${endpoint}/agent-control/v1/web-capture/${name}`, {
    body: JSON.stringify(built.body), headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, method: 'POST'
  });
  return { body: await readAgentControlTestResponseJson(response), status: response.status };
}

function inspect(flags: Record<string, string> = {}) {
  return command('inspect', { url: 'https://short.example/1', ...flags });
}

/** Every row of every table, so any write shows. */
function librarySnapshot() {
  const { driver } = openDatabaseConnection();
  return driver.queryAll<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '%fts%' ORDER BY name"
  ).map(({ name }) => [name, JSON.stringify(driver.queryAll(`SELECT * FROM "${name}"`))]);
}

it('tries a rule on a page without writing, and an import with that rule saved gives the same text', async () => {
  const before = librarySnapshot();
  const automatic = (await inspect()).body;
  expect(automatic).toMatchObject({ final_url: FINAL_URL, rule: null, untrusted_content: true });
  expect((automatic.result as { content: string }).content).toContain('Promoted');

  const found = (await inspect({ find: 'entry BODY' })).body;
  expect(found).toMatchObject({ match_count: 1, matches: [{ html: '<p>Entry <b>body</b>.</p>', path: 'body > div#post.entry > p' }] });

  const tried = (await inspect({ content_selector: '.entry', remove_selector: '.share' })).body;
  expect(tried).toMatchObject({
    result: { status: 'article', title: 'Short entry' }, rule: { scope: null, source: 'test', status: 'applied' },
    selector_matches: { content: 1, remove: 1, title: null }
  });
  expect((await inspect({ content_selector: '.gone' })).body)
    .toMatchObject({ rule: { status: 'missed' }, selector_matches: { content: 0 } });
  // One redirect and one page: every later look read the kept copy.
  expect(pageFetch).toHaveBeenCalledTimes(2);
  expect(librarySnapshot()).toEqual(before);

  await command('rules-save', { content_selector: '.entry', remove_selector: '.share', scope: 'blog.example/a' });
  expect((await inspect()).body).toMatchObject({ result: tried.result, rule: { scope: 'blog.example/a', source: 'saved', status: 'applied' } });
  const imported = await runWebLinkImport('https://short.example/1', undefined, {
    localizeImages: async (markdown) => ({ imageSources: {}, resourceReferences: [], text: markdown })
  });
  if (imported.kind !== 'imported') throw new Error(imported.fallback.reason);
  const row = openDatabaseConnection().driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [imported.result.node_id]);
  expect(row!.content.trim()).toBe((tried.result as { content: string }).content.trim());
});

it('reads the HTML of a page in segments, without scripts and styles', async () => {
  const whole = (await inspect({ show: 'page' })).body.html as Record<string, unknown>;
  expect(whole.content).toContain('Promoted');
  expect(whole.content).not.toMatch(/track\(\)|<style/);
  const part = (await inspect({ limit: '5', offset: '4', selector: '.entry' })).body;
  expect(part).toMatchObject({ html: { content: ' clas', content_end: 9, content_offset: 4, content_truncated: true }, match_count: 1 });
});

it('keeps the library usable while a slow website answers', async () => {
  let answer: (response: Response) => void = () => {};
  pageFetch.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const waiting = inspect({ url: FINAL_URL });
  await vi.waitFor(() => expect(pageFetch).toHaveBeenCalled());
  expect((await command('rules-list')).body).toEqual({ list_rules: [], rules: [] });
  answer(new Response('denied', { status: 403 }));
  expect((await waiting).body.result).toEqual({ http_status: 403, reason: 'blocked', status: 'failed' });
});

it('says why a page cannot be read', async () => {
  pageFetch.mockResolvedValue(new Response(new Uint8Array([0x3c, 0x70, 0x3e, 0xe9, 0xe8, 0x20, 0xff]), { headers: { 'content-type': 'text/html' } }));
  expect((await inspect({ url: FINAL_URL })).body.result).toMatchObject({ reason: 'unreadable', status: 'failed' });
});

it('refuses addresses it must not open and requests it cannot read', async () => {
  expect((await inspect({ url: 'file:///etc/passwd' })).body).toEqual({ error: 'invalid_url' });
  expect((await inspect({ url: 'http://192.168.1.1/' })).body.result).toMatchObject({ reason: 'unreachable' });
  expect((await inspect({ content_selector: 'div[' })).body).toEqual({ error: 'invalid_selector' });
  expect((await inspect({ selector: 'div[' })).body).toEqual({ error: 'invalid_selector' });
  expect((await inspect({ remove_selector: '.share' })).body).toEqual({ error: 'missing_content_selector' });
  expect((await inspect({ find: 'a', selector: 'p' })).body).toEqual({ error: 'conflicting_options' });
  expect((await inspect({ limit: 'many' })).status).toBe(400);
  expect(pageFetch).not.toHaveBeenCalled();
});

it('reads the page the user sent from the browser, and downloads it only when asked to', async () => {
  const seen = `<html><head><title>Members</title></head><body><div class="post"><h1>Members</h1><p>${TEXT.repeat(6)}</p></div></body></html>`;
  keepClippedWebPage('https://short.example/1?utm_source=share', {
    bytes: new TextEncoder().encode(seen), contentType: 'text/html; charset=utf-8', etag: null, finalUrl: 'https://short.example/1', kind: 'ok', lastModified: null
  });
  const sent = await inspect({ content_selector: '.post' });
  expect(sent.body).toMatchObject({ final_url: 'https://short.example/1', page_source: 'browser', result: { status: 'article', title: 'Members' } });
  expect((await inspect({ find: 'Members' })).body).toMatchObject({ page_source: 'browser' });
  expect(pageFetch).not.toHaveBeenCalled();
  expect((await inspect({ page_source: 'website' })).body).toMatchObject({ final_url: FINAL_URL, page_source: 'website' });
  expect((await inspect({ page_source: 'cache' })).status).toBe(400);
});

it('says that a page sent from the browser is gone instead of passing off a download as it', () => {
  vi.useFakeTimers();
  try {
    const page = { bytes: new TextEncoder().encode(PAGE), contentType: null, etag: null, finalUrl: FINAL_URL, kind: 'ok' as const, lastModified: null };
    keepClippedWebPage(FINAL_URL, page);
    vi.advanceTimersByTime(9 * 60_000);
    expect(readClippedWebPage(FINAL_URL)).toBe(page);
    vi.advanceTimersByTime(9 * 60_000);
    expect(readClippedWebPage(FINAL_URL)).toBe(page);
    vi.advanceTimersByTime(10 * 60_000);
    expect(readClippedWebPage(FINAL_URL)).toBe('expired');
  } finally {
    vi.useRealTimers();
  }
});

it('names an expired page in the answer', async () => {
  vi.useFakeTimers({ toFake: ['clearTimeout', 'setTimeout'] });
  const page = { bytes: new TextEncoder().encode(PAGE), contentType: null, etag: null, finalUrl: FINAL_URL, kind: 'ok' as const, lastModified: null };
  keepClippedWebPage('https://short.example/1', page);
  vi.advanceTimersByTime(10 * 60_000);
  vi.useRealTimers();
  expect((await inspect()).body).toMatchObject({ final_url: FINAL_URL, page_source: 'website_browser_page_expired' });
});
