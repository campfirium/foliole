// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('electron', () => ({ app: {}, BrowserWindow: { getAllWindows: () => [] }, nativeTheme: {} }));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));
vi.mock('../ipc/workspaceContentChangedEvents.js', () => ({ notifyWorkspaceContentChanged: vi.fn() }));
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';

import { importClippedPage, type ClippedPage } from './clipperPageImport.js';

const URL_OF_PAGE = 'https://blog.example/post';
const FILLER = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const pageWith = (...paragraphs: string[]) => `<html><head><title>Long post</title></head><body><article><h1>Long post</h1>
  <p>${FILLER.repeat(6)}</p>${paragraphs.map((text) => `<p>${text}</p>`).join('')}</article></body></html>`;
const FIRST = pageWith('The marked sentence stays.', 'Closing words.');

let tempRoot = '';
const clip = (html: string, options: Partial<ClippedPage> = {}) => importClippedPage(
  { html, restore: false, saveCopy: false, url: URL_OF_PAGE, ...options }, { notifyImported: vi.fn() });
const articleText = (id: string | null) => openDatabaseConnection().driver
  .queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [id!])!.content;
const highlightsOf = (id: string | null) => openDatabaseConnection().driver.queryAll<{ anchor_link: string; content: string; id: string }>(
  'SELECT id, content, anchor_link FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [id!]);
const select = (text: string) => ({ selection: { context: '', text } });

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-clipper-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  vi.clearAllMocks();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('replaces the saved text at once, own edits included, and moves the highlight with its sentence', async () => {
  const { node_id: id } = await clip(FIRST, select('The marked sentence stays.'));
  const { driver } = openDatabaseConnection();
  driver.execute("UPDATE nodes SET title = 'Long post, mine', content = replace(content, '# Long post', '# Long post, mine') WHERE id = ?", [id!]);
  const outcome = await clip(pageWith('A new opening.', 'The marked sentence stays.', 'A new ending.'), { update: true });

  expect(outcome).toEqual({ node_id: id, status: 'updated' });
  const text = articleText(id);
  expect(text).toContain('A new opening.');
  expect(text).toContain('A new ending.');
  expect(text).not.toContain('Closing words.');
  expect(text).not.toContain('mine');
  const [highlight, ...others] = highlightsOf(id);
  expect(others).toEqual([]);
  const { locator } = JSON.parse(highlight!.anchor_link) as { locator: { from: number; to: number } };
  expect(text.slice(locator.from, locator.to)).toBe('The marked sentence stays.');
  expect(notifyWorkspaceContentChanged).toHaveBeenLastCalledWith(null,
    { workspaceScope: { kind: 'nodes', nodeIds: [id, highlight!.id] } });
  expect(driver.queryAll("SELECT id FROM nodes WHERE title = 'Long post' AND deleted_at IS NULL")).toHaveLength(1);
});

it('keeps an excerpt whose sentence is gone from the page', async () => {
  const { node_id: id } = await clip(FIRST, select('The marked sentence stays.'));
  await clip(pageWith('Something else.'), { update: true });
  const [highlight] = highlightsOf(id);
  expect(highlight!.content).toBe('The marked sentence stays.');
  expect(JSON.parse(highlight!.anchor_link)).not.toHaveProperty('locator');
});

it('keeps a title the user chose', async () => {
  const { node_id: id } = await clip(FIRST);
  const { driver } = openDatabaseConnection();
  driver.execute("UPDATE nodes SET title = 'My title' WHERE id = ?", [id!]);
  await clip(pageWith('Changed.'), { update: true });
  expect(driver.queryOne('SELECT title FROM nodes WHERE id = ?', [id!])).toEqual({ title: 'My title' });
});

it('leaves the text as it is for an unchanged page', async () => {
  const { node_id: id } = await clip(FIRST);
  const before = articleText(id);
  expect(await clip(FIRST, { update: true })).toEqual({ node_id: id, status: 'updated' });
  expect(articleText(id)).toBe(before);
});

it('leaves the article alone when the page can no longer be read', async () => {
  const { node_id: id } = await clip(FIRST);
  const before = articleText(id);
  const outcome = await clip('<html><head><title>Just a moment...</title></head><body><p>Verify you are human</p></body></html>', { update: true });
  expect(outcome).toEqual({ node_id: null, status: 'blocked' });
  expect(articleText(id)).toBe(before);
});

it('offers no update for a Readwise document or a PDF', async () => {
  const { node_id: id } = await clip(FIRST);
  const before = articleText(id);
  const { driver } = openDatabaseConnection();
  for (const change of ["remote_provider = 'readwise'", "remote_provider = NULL, source_kind = 'pdf'"]) {
    driver.execute(`UPDATE import_sources SET ${change} WHERE latest_node_id = ?`, [id!]);
    expect(await clip(pageWith('Changed.'), { update: true })).toEqual({ node_id: id, status: 'existing' });
  }
  expect(articleText(id)).toBe(before);
});

it('leaves a saved conversation whole when the page loaded only its later messages', async () => {
  const chat = (first: number) => `<html><head><title>Talk</title></head><body><main>${[0, 1, 2, 3].map((offset) => {
    const role = offset % 2 === 0 ? 'user' : 'assistant';
    return `<section data-testid="conversation-turn-${first + offset}" data-turn="${role}"><div data-message-author-role="${role}"><p>${FILLER.repeat(2)}message ${first + offset}</p></div></section>`;
  }).join('')}</main></body></html>`;
  const url = 'https://chatgpt.com/c/6b2a0fdb-f4ac';
  const { node_id: id } = await clip(chat(1), { url, ...select('message 2') });
  const before = articleText(id);
  expect(before).toContain('message 1');

  expect(await clip(chat(27), { update: true, url })).toEqual({ node_id: null, status: 'no_article' });
  expect(articleText(id)).toBe(before);
  expect(highlightsOf(id)).toHaveLength(1);
  // A page that starts from the beginning still updates it.
  expect(await clip(chat(1), { update: true, url })).toEqual({ node_id: id, status: 'updated' });
});
