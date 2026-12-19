// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
const pageFetch = vi.hoisted(() => vi.fn<(url: string) => Promise<Response>>());
vi.mock('electron', () => ({
  app: { getPath: () => appDataDir, getVersion: () => '0.0.0', isPackaged: false },
  BrowserWindow: { getAllWindows: () => [] },
  net: {},
  session: { fromPartition: () => ({}) }
}));
vi.mock('../manualRedirectFetch.js', () => ({ fetchWithManualRedirect: (_net: unknown, url: string) => pageFetch(url) }));
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import { FEED_FETCH_SETTINGS_KEY } from '../../lib/core/feed/feedSchedule.js';
import { webListAddress } from '../../lib/core/feed/webListRule.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type { WebPageRuleDraft, WebPageRuleOverview } from '../../lib/platform/nativeWebPageRuleContract.js';
import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { saveJsonSetting } from '../database/settingsStore.js';
import { addFeedSubscription } from '../feed/feedFetcher.js';
import { createFeedFetcherDeps } from '../feed/feedRuntime.js';
import { runWebLinkImport } from '../import/webLinkImport.js';

import { handleWebPageRuleCommand } from './webPageRuleCommands.js';

const TEXT = 'Incremental reading keeps many articles moving a little every day instead of finishing one at once. ';
const PAGE = `<html><head><title>Reading | Blog</title></head><body>
  <article><h1>Promoted</h1><p>${TEXT.repeat(8)}</p></article>
  <div class="entry"><h1>Short entry</h1><p>Entry body.</p><p class="share">Share this</p></div></body></html>`;

let pageCount = 0;
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-web-page-rule-commands-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

const list = () => handleWebPageRuleCommand(NATIVE_COMMANDS.listWebPageRules, {}) as WebPageRuleOverview;
const save = (draft: Partial<WebPageRuleDraft>, editing: string | null = null) =>
  handleWebPageRuleCommand(NATIVE_COMMANDS.saveWebPageRule, { draft: { content: '', remove: '', scope: '', title: '', ...draft }, editing });
const remove = (scope: string) => handleWebPageRuleCommand(NATIVE_COMMANDS.deleteWebPageRule, { scope });

/** Imports a page never imported before, and reads what reached the library. */
async function importFrom(site: string) {
  pageCount += 1;
  const outcome = await runWebLinkImport(`https://${site}/${pageCount}`, undefined, {
    fetch: async () => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
    localizeImages: async (markdown) => ({ imageSources: {}, resourceReferences: [], text: markdown })
  });
  if (outcome.kind !== 'imported') throw new Error(outcome.fallback.reason);
  return openDatabaseConnection().driver.queryOne<{ content: string }>('SELECT content FROM nodes WHERE id = ?', [outcome.result.node_id])!.content;
}

it('reads the next page by the rule as it was just added, edited, moved or deleted', async () => {
  expect(await importFrom('blog.example/a')).toContain('Promoted');

  expect(save({ content: ' .entry ', scope: 'https://www.blog.example/a/' }))
    .toEqual({ rule: { content: '.entry', scope: 'blog.example/a' }, status: 'saved' });
  expect(await importFrom('blog.example/a')).toContain('Share this');

  expect(save({ content: '.entry', remove: '.share', scope: 'blog.example/a' }, 'blog.example/a')).toMatchObject({ status: 'saved' });
  const edited = await importFrom('blog.example/a');
  expect(edited).toContain('Entry body.');
  expect(edited).not.toContain('Share this');

  // Moving the rule to another path leaves nothing behind at the old one.
  expect(save({ content: '.entry', scope: 'blog.example/b' }, 'blog.example/a')).toMatchObject({ status: 'saved' });
  expect(list().rules).toEqual([{ content: '.entry', scope: 'blog.example/b' }]);
  expect(await importFrom('blog.example/a')).toContain('Promoted');
  expect(await importFrom('blog.example/b')).toContain('Entry body.');

  expect(remove('blog.example/b')).toBe(true);
  expect(await importFrom('blog.example/b')).toContain('Promoted');
});

it('names the field that cannot be saved and keeps the saved rules as they were', () => {
  save({ content: 'main', scope: 'one.example' });
  save({ content: 'article', scope: 'two.example' });
  const before = list();
  expect(save({ content: 'main', scope: 'not a site' })).toEqual({ field: 'scope', status: 'invalid' });
  expect(save({ content: 'div[', scope: 'three.example' })).toEqual({ field: 'content', status: 'invalid' });
  // The page parser here reads it, a phone's does not.
  expect(save({ content: 'main', scope: 'three.example', title: 'h1:contains("A")' })).toEqual({ field: 'title', status: 'invalid' });
  expect(save({ content: 'main', remove: '.a,,', scope: 'one.example' }, 'one.example')).toEqual({ field: 'remove', status: 'invalid' });
  // Neither adding nor moving a rule replaces another one unseen.
  expect(save({ content: 'p', scope: 'www.two.example' })).toEqual({ status: 'scope_taken' });
  expect(save({ content: 'p', scope: 'two.example' }, 'one.example')).toEqual({ status: 'scope_taken' });
  expect(list()).toEqual(before);
});

it('names the subscription of a post list rule, and leaves it out while Feed is off', async () => {
  pageFetch.mockImplementation(async (url) => url.startsWith('https://lab.example/news')
    ? new Response('<title>Lab news</title><div class="news"><a href="/one">one</a><a href="/two">two</a></div>', { headers: { 'content-type': 'text/html' } })
    : new Response('', { status: 404 }));
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: true });
  const { subscription } = await addFeedSubscription(createFeedFetcherDeps(), { url: webListAddress('https://lab.example/news', '.news a') }) as { subscription: { id: string } };
  // The new posts queue for their full text in the background, so the library is read in turn, as every command does.
  const lists = () => runWithDatabaseConnectionOwner(() => list().lists);
  expect(await lists()).toEqual([{ pageUrl: 'https://lab.example/news', subscriptionId: subscription.id, title: 'Lab news' }]);
  await runWithDatabaseConnectionOwner(() => saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: false }));
  expect(await lists()).toEqual([]);
});
