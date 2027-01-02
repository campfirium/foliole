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
import { drainDirtyNodeSyncVersions } from '../database/nodeSyncVersionDrain.js';
import { saveWebPageRule } from '../database/webPageRuleSettings.js';

import { copyClippedPage } from './clipperPageCopy.js';
import { importClippedPage } from './clipperPageImport.js';
import { CLIPPER_PATHS, createClipperHttpServer } from './clipperServer.js';

const ORIGIN = 'chrome-extension://abcdefghijklmnopabcdefghijklmnop';
const PAGE_URL = 'https://news.example/post';
const VIDEO_URL = 'https://www.youtube.com/watch?v=aircAruvnKk&t=90s';
const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Long post</title></head><body><nav>Home</nav><article><h1>Long post</h1><p>${TEXT.repeat(8)}</p>
  <h2>Steps</h2><ul><li>Read</li></ul><img src="https://news.example/a.png" alt="Chart"></article><aside class="note">${TEXT.repeat(3)}</aside></body></html>`;

let endpoint = '';
let server: http.Server;
let tempRoot = '';
const localFetch = globalThis.fetch;
const networkFetch = vi.fn<typeof fetch>();

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-clipper-copy-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  networkFetch.mockReset().mockRejectedValue(new Error('offline'));
  vi.stubGlobal('fetch', networkFetch);
  server = createClipperHttpServer({
    connect: () => ({ status: 'denied' }), copyPage: copyClippedPage,
    importPage: (page) => importClippedPage(page, { notifyImported: vi.fn() }), instance: 'test',
    isAuthorized: (origin, authorization) => origin === ORIGIN && authorization === 'Bearer dev-key',
    openArticle: vi.fn(), repairPage: vi.fn()
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  vi.unstubAllGlobals();
  await new Promise((resolve) => server.close(resolve));
  await drainDirtyNodeSyncVersions();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function copy(html: string, url: string, authorization = 'Bearer dev-key') {
  const response = await localFetch(`${endpoint}${CLIPPER_PATHS.copies}`, {
    body: JSON.stringify({ html, url }), headers: { Authorization: authorization, Origin: ORIGIN }, method: 'POST'
  });
  return { body: await response.json() as Record<string, string>, status: response.status };
}

function librarySize() {
  return openDatabaseConnection().driver.queryOne<{ nodes: number; sources: number }>(
    'SELECT (SELECT COUNT(*) FROM nodes) AS nodes, (SELECT COUNT(*) FROM import_sources) AS sources');
}

it('answers the article as Markdown and leaves the library and the network alone', async () => {
  const before = librarySize();
  const { body } = await copy(PAGE, PAGE_URL);

  expect(body.status).toBe('copied');
  expect(body.text).toMatch(/^# Long post\n/);
  expect(body.text).toContain('## Steps');
  expect(body.text).toMatch(/^[-*] +Read$/m);
  expect(body.text).toContain('![Chart](https://news.example/a.png)');
  expect(body.text).not.toContain('Home');
  expect(librarySize()).toEqual(before);
  expect(networkFetch).not.toHaveBeenCalled();
});

it('copies a page the library already holds', async () => {
  await importClippedPage({ html: PAGE, restore: false, saveCopy: false, url: PAGE_URL }, {
    localizeImages: async (text) => ({ imageSources: {}, resourceReferences: [], text }), notifyImported: vi.fn()
  });
  const before = librarySize();

  expect((await copy(PAGE, PAGE_URL)).body.status).toBe('copied');
  expect(librarySize()).toEqual(before);
});

it('follows the custom rule of the site, and says when it found nothing', async () => {
  saveWebPageRule({ content: '.note', scope: 'news.example' });
  const { body } = await copy(PAGE, PAGE_URL);
  expect(body.status).toBe('copied');
  expect(body.text).not.toContain('## Steps');

  const missed = await copy(PAGE.replace('class="note"', ''), PAGE_URL);
  expect(missed.body.status).toBe('rule_missed');
  expect(missed.body.text).toContain('## Steps');
});

it('gives only the transcript of a video, or says that it has none', async () => {
  const captions = { captionTracks: [{ kind: 'asr', languageCode: 'en' }] };
  networkFetch.mockImplementation(async (url) => Response.json(String(url).includes('/player?')
    ? youtubePlayerAnswer(captions, { viewCount: '1200' }) : youtubePanelAnswer([{ lines: [[65, 'What is said in it.']], title: 'Chapter 1: Start' }])));
  const { body } = await copy(PAGE, VIDEO_URL);

  expect(body.status).toBe('copied');
  for (const part of ['A Talk & Its Title', 'A Channel', '## Start', '1:05', 'What is said in it.']) expect(body.text).toContain(part);
  for (const part of ['First line', '1,200 views', '![']) expect(body.text).not.toContain(part);

  networkFetch.mockImplementation(async () => Response.json(youtubePlayerAnswer(null)));
  expect((await copy(PAGE, VIDEO_URL)).body).toEqual({ status: 'no_transcript' });
});

it('answers why there is nothing to copy, and only to an allowed extension', async () => {
  const blocked = await copy('<html><head><title>Just a moment...</title></head><body><p>Verify you are human</p></body></html>', PAGE_URL);
  const empty = await copy('<html><head><title>Feed</title></head><body><p>Nothing here</p></body></html>', PAGE_URL);
  const stranger = await copy(PAGE, PAGE_URL, 'Bearer other');

  expect([blocked.body, empty.body, stranger.status]).toEqual([{ status: 'blocked' }, { status: 'no_article' }, 401]);
});
