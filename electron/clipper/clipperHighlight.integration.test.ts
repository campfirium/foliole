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
vi.mock('../mirror/mirrorSyncScheduler.js', () => ({ scheduleMirrorSync: vi.fn() }));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { importClippedPage } from './clipperPageImport.js';

const URL_OF_PAGE = 'https://blog.example/post';
const FILLER = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Long post</title></head><body><article><h1>Long post</h1>
  <p>${FILLER.repeat(6)}</p>
  <p>Read the <a href="https://example.com/guide">short guide</a> before you <strong>start reading</strong> today.</p>
  <p>第一段说，记忆需要重复。然后讲别的事情。</p>
  <p>第二段说，记忆需要重复。最后作一个总结。</p>
  <p>Closing words of the article end here.</p></article></body></html>`;

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-clipper-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

const clip = (text?: string, context = '', html = PAGE) => importClippedPage(
  { html, restore: false, saveCopy: false, url: URL_OF_PAGE, ...(text ? { selection: { context, text } } : {}) }, { notifyImported: vi.fn() });

function highlights(articleId: string | null) {
  return openDatabaseConnection().driver.queryAll<{ anchor_link: string | null; content: string }>(
    'SELECT anchor_link, content FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [articleId!]
  ).map(({ anchor_link: anchor, content }) => ({
    content, isExcerpt: anchor !== null,
    locator: anchor ? (JSON.parse(anchor) as { locator?: { from: number; to: number } }).locator ?? null : null
  }));
}

function articleText(id: string | null) {
  return openDatabaseConnection().driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [id!])!.content;
}

it('saves the article with the selected text highlighted in it, then adds another to the same article', async () => {
  const first = await clip('Closing words of the article');
  const second = await clip('第一段说，记忆需要重复。');

  expect([first.status, first.highlight, second.status, second.highlight]).toEqual(['saved', 'added', 'existing', 'added']);
  expect(second.node_id).toBe(first.node_id);
  const text = articleText(first.node_id);
  expect(highlights(first.node_id).map(({ locator }) => text.slice(locator!.from, locator!.to)).sort())
    .toEqual(['Closing words of the article', '第一段说，记忆需要重复。']);
});

it('highlights text that carries a link and bold words in the article', async () => {
  const { highlight, node_id: id } = await clip('Read the short guide before you start reading today.');
  expect(highlight).toBe('added');
  expect(highlights(id)[0]!.content).toContain('[short guide](https://example.com/guide)');
});

it('highlights a selection that runs over two paragraphs', async () => {
  const { highlight, node_id: id } = await clip('然后讲别的事情。\n\n第二段说，记忆需要重复。');
  expect(highlight).toBe('added');
  expect(highlights(id)[0]!.content).toBe('然后讲别的事情。\n\n第二段说，记忆需要重复。');
});

it('uses the paragraph to tell repeated text apart', async () => {
  const { highlight, node_id: id } = await clip('记忆需要重复', '第二段说，记忆需要重复。最后作一个总结。');
  expect(highlight).toBe('added');
  expect(articleText(id).slice(0, highlights(id)[0]!.locator!.from).endsWith('第二段说，')).toBe(true);
});

it.each([
  ['repeated text whose paragraph is unknown', '记忆需要重复'],
  ['text the article does not have', '这句话只在评论里出现过，正文没有。']
])('keeps %s under the article without a place', async (_name, text) => {
  const { highlight, node_id: id } = await clip(text);
  expect(highlight).toBe('unlocated');
  expect(highlights(id)).toEqual([{ content: text, isExcerpt: true, locator: null }]);
});

it.each(['Closing words of the article', '这句话只在评论里出现过，正文没有。'])('does not add "%s" twice', async (text) => {
  const { node_id: id } = await clip(text);
  expect(await clip(text)).toEqual({ can_update: true, highlight: 'exists', node_id: id, status: 'existing' });
  expect(highlights(id)).toHaveLength(1);
});

it('leaves an article in the trash alone', async () => {
  const { node_id: id } = await clip();
  openDatabaseConnection().driver.execute('UPDATE nodes SET deleted_at = ? WHERE id = ?', ['2026-12-01T00:00:00.000Z', id!]);
  expect(await clip('Closing words of the article')).toEqual({ node_id: id, status: 'in_trash' });
  expect(highlights(id)).toEqual([]);
});

const link = (name: string) => `<a href="https://example.com/wiki/${name}">${name}</a>`;
const note = (n: number) => `<sup id="cite_ref-${n}" class="reference"><a href="#cite_note-${n}">[${n}]</a></sup>`;
const NOTED_PAGE = `<html><head><title>Noted post</title></head><body><article><h1>Noted post</h1>
  <p>The curve supports ${link('Memory')} failure:${note(1)} transience is one kind of memory loss.${note(2)}</p>
  <p>He thought that forgetting depends on ${FILLER}such as ${link('stress')} and ${link('sleep')}.&nbsp; ${FILLER.repeat(3)}</p>
  <p>He went on to say that ${link('training')} helps. ${FILLER.repeat(3)}He named two methods:</p>
  <ol><li id="cite_note-1"><a href="#cite_ref-1">^</a> First source, only named in the note.</li>
  <li id="cite_note-2"><a href="#cite_ref-2">^</a> Second source.</li></ol></article></body></html>`;

const NOTED = 'The curve supports Memory failure:[1] transience is one kind of memory loss.[2]';
const LONG = `He thought that forgetting depends on ${FILLER}such as stress and sleep.  ${FILLER.repeat(3)}`.trim();
const NEXT = `He went on to say that training helps. ${FILLER.repeat(3)}He named two methods:`;

async function highlighted(text: string, context = text) {
  const { highlight, node_id: id } = await clip(text, context, NOTED_PAGE);
  expect(highlight).toBe('added');
  const { from, to } = highlights(id)[0]!.locator!;
  return articleText(id).slice(from, to);
}

it('highlights a whole paragraph with footnote markers, and only once', async () => {
  const marked = await highlighted(NOTED);
  expect(marked.startsWith('The curve supports [Memory]')).toBe(true);
  expect(marked).toMatch(/memory loss\.\^\[2\](\{[^}]*\})?$/);
  expect((await clip(NOTED, NOTED, NOTED_PAGE)).highlight).toBe('exists');
});

it('highlights a long selection with links that runs into the next paragraph', async () => {
  const marked = await highlighted(`${LONG}\n\n${NEXT}`, '');
  expect(marked.startsWith('He thought that forgetting')).toBe(true);
  expect(marked.endsWith('He named two methods:')).toBe(true);
});

it('keeps the link whole when the selection starts inside its words', async () => {
  expect(await highlighted('ory failure', '')).toMatch(/^\[Memory\]\([^)]*\) failure$/);
});

it('tells words apart by their case', async () => {
  expect(await highlighted('Memory', '')).toBe('Memory');
});

const ODD_PAGE = `<html><head><title>Odd post</title></head><body><article><h1>Odd post</h1>
  <p>${FILLER.repeat(6)}</p>
  <p>The release is 15 pages long and keeps a separate appendix.</p>
  <p>A List&lt;String&gt; holds the names, and <a href="https://example.com/a">https://example.com/a</a> explains it ★★★ well.</p>
  <p>The <b>first curve</b> <b>of forgetting</b> measures decline.</p>
  <table><tr><th>Name</th><th>Kind</th></tr><tr><td>alpha one</td><td>beta one</td></tr><tr><td>alpha two</td><td>beta two</td></tr></table>
  </article></body></html>`;

it.each(['A List<String> holds the names, and https://example.com/a explains it', '★★★', 'The first curve of forgetting measures decline.'])(
  'highlights "%s" as the page shows it', async (text) => {
    expect((await clip(text, '', ODD_PAGE)).highlight).toBe('added');
  });

it.each([
  ['a number written another way', 'release is 1.5 pages', ''],
  ['part of a word from elsewhere on the page', 'rate', 'Exchange rate today'],
  ['cells of two table rows', 'beta one\nalpha two', '']
])('does not mark %s', async (_name, text, context) => {
  expect((await clip(text, context, ODD_PAGE)).highlight).toBe('unlocated');
});
