// @vitest-environment node
import { promises as fs } from 'node:fs';
import type http from 'node:http';
import type { AddressInfo } from 'node:net';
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

import { youtubePanelAnswer, youtubePlayerAnswer } from '../../lib/core/import/youtubeTranscriptFixture.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { upsertNodeSnapshot } from '../database/nodeMutations.js';
import { saveNodeReadingState } from '../database/nodeReadingState.js';
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { softDeleteNodesWithParents } from '../database/nodeTrashTransitions.js';
import { readClippedWebPage, releaseClippedWebPages } from '../import/clippedWebPages.js';
import { inspectWebLink } from '../import/webLinkInspect.js';

import { importClippedPage } from './clipperPageImport.js';
import { repairClippedPage } from './clipperPageRepair.js';
import { CLIPPER_PATHS, createClipperHttpServer } from './clipperServer.js';

const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const URL_OF_PAGE = 'https://weibo.example/1234/post';
const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Long post</title></head><body><nav>Home</nav>
  <article><h1>Long post</h1><p>${TEXT.repeat(8)}</p><p>中文正文也要完整保留。</p></article></body></html>`;

let endpoint = '';
let server: http.Server;
let tempRoot = '';
const notifyImported = vi.fn();
const openArticle = vi.fn();
const openMainWindow = vi.fn(async () => null);
const requestRepair = vi.fn();
const localFetch = globalThis.fetch;
const networkFetch = vi.fn(async () => { throw new Error('The page must not be downloaded again.'); });

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-clipper-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  for (const mock of [notifyImported, openArticle, openMainWindow, requestRepair]) mock.mockClear();
  networkFetch.mockClear();
  vi.stubGlobal('fetch', networkFetch);
  server = createClipperHttpServer({
    connect: () => ({ status: 'denied' }), copyPage: async () => ({ status: 'no_article' }), importPage: (page) => importClippedPage(page, { notifyImported }), instance: 'test',
    isAuthorized: (origin, authorization) => origin === ORIGIN && authorization === 'Bearer dev-key',
    openArticle,
    repairPage: (page) => repairClippedPage(page, { openMainWindow, requestRepair })
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  releaseClippedWebPages();
  await new Promise((resolve) => server.close(resolve));
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function send(page: object, headers: Record<string, string> = {}, path: keyof typeof CLIPPER_PATHS = 'pages') {
  const response = await localFetch(`${endpoint}${CLIPPER_PATHS[path]}`, {
    body: JSON.stringify(page), headers: { Authorization: 'Bearer dev-key', Origin: ORIGIN, ...headers }, method: 'POST'
  });
  return { body: await response.json() as Record<string, unknown>, status: response.status };
}

function savedArticles() {
  return openDatabaseConnection().driver.queryAll<{ content: string; source_locator: string }>(
    'SELECT n.content, s.source_locator FROM import_sources s JOIN nodes n ON n.id = s.latest_node_id');
}

it('saves the page as sent, without downloading it, and shows it in the open windows', async () => {
  const { body, status } = await send({ html: PAGE, url: `${URL_OF_PAGE}?utm_source=share` });

  expect({ ...body, status }).toMatchObject({ node_id: expect.any(String), status: 200 });
  expect(body.status).toBe('saved');
  const [article, ...others] = savedArticles();
  expect(others).toEqual([]);
  expect(article!.source_locator).toBe(URL_OF_PAGE);
  expect(article!.content).toContain('Incremental reading keeps many articles');
  expect(article!.content).toContain('中文正文也要完整保留。');
  expect(article!.content).not.toContain('Home');
  expect(networkFetch).not.toHaveBeenCalled();
  expect(notifyImported).toHaveBeenCalledOnce();
});

it('keeps one article when the page is saved twice at once and again later', async () => {
  const page = { html: PAGE, url: URL_OF_PAGE };
  const [first, second] = await Promise.all([send(page), send(page)]);
  const later = await send(page);

  expect(second.body.node_id).toBe(first.body.node_id);
  expect(later.body).toEqual({ can_update: true, node_id: first.body.node_id, status: 'existing' });
  expect(savedArticles()).toHaveLength(1);
});

it('puts two passages sent at the same time into one article', async () => {
  const pages = ['中文正文也要完整保留。', '不在正文里的一句话。'].map((text) => ({ html: PAGE, selection: { context: '', text }, url: URL_OF_PAGE }));
  const [first, second] = await Promise.all(pages.map((page) => send(page)));

  expect([first!.body.highlight, second!.body.highlight]).toEqual(['added', 'unlocated']);
  expect(second!.body.node_id).toBe(first!.body.node_id);
  expect(savedArticles()).toHaveLength(1);
});

it('adds another article only when asked, and leaves the first one alone', async () => {
  const first = await send({ html: PAGE, url: URL_OF_PAGE });
  const copy = await send({ html: PAGE, save_copy: true, url: URL_OF_PAGE });

  expect(copy.body.status).toBe('saved');
  expect(copy.body.node_id).not.toBe(first.body.node_id);
  expect(savedArticles()).toHaveLength(2);
});

it('says that a page is in the trash, and brings it back only when asked', async () => {
  const first = await send({ html: PAGE, url: URL_OF_PAGE });
  const { driver } = openDatabaseConnection();
  driver.execute('UPDATE nodes SET deleted_at = ? WHERE id = ?', ['2026-12-01T00:00:00.000Z', first.body.node_id as string]);

  expect((await send({ html: PAGE, url: URL_OF_PAGE })).body).toEqual({ node_id: first.body.node_id, status: 'in_trash' });
  expect(driver.queryOne<{ deleted_at: string | null }>('SELECT deleted_at FROM nodes WHERE id = ?', [first.body.node_id as string])!.deleted_at)
    .not.toBeNull();

  const selection = { context: '', text: '中文正文也要完整保留。' };
  expect((await send({ html: PAGE, restore: true, selection, url: URL_OF_PAGE })).body)
    .toEqual({ highlight: 'added', node_id: first.body.node_id, status: 'restored' });
  expect((await send({ html: PAGE, url: URL_OF_PAGE })).body.status).toBe('existing');
  expect(savedArticles()).toHaveLength(1);
});

it('retakes the reading slot of a restored article, and leaves a highlight deleted earlier in the trash', async () => {
  const selection = { context: '', text: '中文正文也要完整保留。' };
  const first = await send({ html: PAGE, selection, url: URL_OF_PAGE });
  const articleId = first.body.node_id as string;
  const { driver } = openDatabaseConnection();
  const childIds = () => driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ? ORDER BY id', [articleId]).map((row) => row.id);
  const [highlightId, ...extra] = childIds();
  expect(extra).toEqual([]);
  // A folder reads its topics in order: the article is the active one and the next waits behind it.
  const now = '2026-12-01T00:00:00.000Z';
  const seed = (nodeId: string, parentNodeId: string | null, kind: 'folder' | 'topic', position: number) => upsertNodeSnapshot({
    nodeId, parentNodeId, kind, title: nodeId, isTitleManual: true, content: kind === 'topic' ? `# ${nodeId}` : '', reveal: null, review: null,
    reading: null, anchorLink: null, position, createdAt: now, updatedAt: now, ...(kind === 'folder' ? { sequentialReadingEnabled: true } : {}) });
  seed('source', null, 'folder', 5);
  seed('next', 'source', 'topic', 1);
  driver.execute('UPDATE nodes SET parent_id = ? WHERE id = ?', ['source', articleId]);
  driver.execute('UPDATE nodes SET manual_child_order = ? WHERE id = ?', [JSON.stringify([articleId, 'next']), 'source']);
  for (const [nodeId, state] of [[articleId, 'active'], ['next', 'locked']] as const) {
    saveNodeReadingState({ nodeId, updatedAt: now, reading: { intervalDurationMs: 0, intervalGrowthFactor: 1, lastHandledAt: now, nextAt: now,
      priority: 0, readingPosition: 0, repetitionCount: 0, state } });
  }
  const readingState = (id: string) => driver.queryOne<{ state: string }>('SELECT state FROM node_reading WHERE node_id = ?', [id])?.state;
  const deletedAt = (id: string) => driver.queryOne<{ deleted_at: string | null }>('SELECT deleted_at FROM nodes WHERE id = ?', [id])!.deleted_at;
  driver.execute("UPDATE nodes SET deleted_at = '2026-11-30T00:00:00.000Z' WHERE id = ?", [highlightId!]);
  softDeleteNodesWithParents({ nodeIds: [articleId], deletedAt: now });
  expect(readingState('next')).toBe('active');

  expect((await send({ html: PAGE, restore: true, url: URL_OF_PAGE })).body).toEqual({ node_id: articleId, status: 'restored' });

  expect(deletedAt(articleId)).toBeNull();
  expect(deletedAt(highlightId!)).toBe('2026-11-30T00:00:00.000Z');
  expect({ article: readingState(articleId), next: readingState('next') }).toEqual({ article: 'active', next: 'locked' });
});

it('brings back the highlight deleted together with the article', async () => {
  const selection = { context: '', text: '中文正文也要完整保留。' };
  const first = await send({ html: PAGE, selection, url: URL_OF_PAGE });
  const articleId = first.body.node_id as string;
  const { driver } = openDatabaseConnection();
  const highlightIds = driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ?', [articleId]).map((row) => row.id);
  expect(highlightIds).toHaveLength(1);
  softDeleteNodesWithParents({ nodeIds: [articleId, ...highlightIds], deletedAt: '2026-12-01T00:00:00.000Z' });

  expect((await send({ html: PAGE, restore: true, url: URL_OF_PAGE })).body).toEqual({ node_id: articleId, status: 'restored' });

  expect(driver.queryAll('SELECT id FROM nodes WHERE id IN (SELECT value FROM json_each(?)) AND deleted_at IS NOT NULL',
    [JSON.stringify([articleId, ...highlightIds])])).toEqual([]);
});

it('opens an article only for an allowed extension', async () => {
  expect((await send({ node_id: 'node-1' }, {}, 'opens')).body).toEqual({ status: 'opened' });
  expect((await send({ node_id: 'node-1' }, { Authorization: '' }, 'opens')).status).toBe(401);
  expect((await send({ node_id: '../x' }, {}, 'opens')).status).toBe(400);
  expect(openArticle.mock.calls).toEqual([['node-1']]);
});

it.each([
  ['a web page', { Origin: 'https://evil.example' }, 403],
  ['another extension', { Origin: 'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba' }, 401],
  ['a wrong key', { Authorization: 'Bearer other' }, 401]
])('refuses %s and saves nothing', async (_name, headers, status) => {
  expect((await send({ html: PAGE, url: URL_OF_PAGE }, headers)).status).toBe(status);
  expect(savedArticles()).toEqual([]);
});

it('gives a page to an agent only when the user asks to have it fixed', async () => {
  await send({ html: PAGE, url: URL_OF_PAGE });
  expect(readClippedWebPage(URL_OF_PAGE)).toBeNull();

  const { body } = await send({ html: PAGE, url: URL_OF_PAGE }, {}, 'repairs');
  expect(body).toEqual({ status: 'repair_opened' });
  expect([openMainWindow.mock.calls.length, requestRepair.mock.calls]).toEqual([1, [[URL_OF_PAGE]]]);
  expect(await inspectWebLink({ url: URL_OF_PAGE })).toMatchObject({ page_source: 'browser', result: { status: 'article', title: 'Long post' } });
  expect(networkFetch).not.toHaveBeenCalled();
  expect((await send({ html: PAGE, url: URL_OF_PAGE }, { Authorization: '' }, 'repairs')).status).toBe(401);
  expect(savedArticles()).toHaveLength(1);
});

it('answers why a bot check or a page without an article is not saved', async () => {
  const blocked = await send({ html: '<html><head><title>Just a moment...</title></head><body><p>Verify you are human</p></body></html>', url: URL_OF_PAGE });
  const empty = await send({ html: '<html><head><title>Feed</title></head><body><p>Nothing here</p></body></html>', url: URL_OF_PAGE });
  const local = await send({ html: PAGE, url: 'file:///etc/hosts' });

  expect([blocked.body.status, empty.body.status, local.status]).toEqual(['blocked', 'no_article', 400]);
  expect(savedArticles()).toEqual([]);
});

it('saves an open video as its transcript, or says that it has none', async () => {
  const captions = { captionTracks: [{ kind: 'asr', languageCode: 'en' }] };
  const answers = vi.fn<typeof fetch>(async (url) => Response.json(String(url).includes('/player?')
    ? youtubePlayerAnswer(captions) : youtubePanelAnswer([{ lines: [[65, 'What is said in it.']], title: 'Chapter 1: Start' }])));
  vi.stubGlobal('fetch', answers);
  const watched = 'https://www.youtube.com/watch?v=aircAruvnKk&t=90s';
  expect((await send({ html: PAGE, url: watched })).body.status).toBe('saved');
  const [video] = savedArticles();
  expect(video!.source_locator).toBe('https://www.youtube.com/watch?v=aircAruvnKk');
  expect(video!.content).toContain('## Start');
  expect(video!.content).toContain('[1:05](https://www.youtube.com/watch?v=aircAruvnKk&t=65s) What is said in it.');
  expect((await send({ html: PAGE, url: 'https://youtu.be/aircAruvnKk' })).body.status).toBe('existing');

  answers.mockRejectedValue(new Error('offline'));
  const unread = await send({ html: '<html><head><title>(3) Tom &amp; Ann - YouTube</title></head></html>', url: 'https://www.youtube.com/watch?v=jfKfPfyJRdk' });
  expect(unread.body.status).toBe('no_transcript');
  expect(savedArticles().map(({ content }) => content).join('\n')).toContain('# Tom & Ann');
});
