// @vitest-environment node
import { promises as fs } from 'node:fs';
import type http from 'node:http';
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
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(appDataDir, 'cache'), app_config_dir: path.join(appDataDir, 'config'),
    app_data_dir: appDataDir, app_log_dir: path.join(appDataDir, 'logs')
  })
}));

import { FEED_FETCH_SETTINGS_KEY } from '../../lib/core/feed/feedSchedule.js';
import { getFeedItem, ingestFeedItems, insertFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { buildAgentCliBody } from '../../scripts/agent-control/foliole-agent-arguments.mjs';
import {
  closeAgentControlTestServer, readAgentControlTestResponseJson, startAgentControlTestServer
} from '../agentControl/agentControlTestServer.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { saveJsonSetting } from '../database/settingsStore.js';

import { saveFeedItemCommand } from './feedLibrarySaveCommand.js';
import { openFeedDatabase, requestFeedItemFullText } from './feedRuntime.js';

const URL_A = 'https://blog.example/posts/a';
const JUNK = 'Subscribe to our newsletter and discover many more wonderful offers from our partners today. ';
const PAGE = `<html><head><title>Post</title></head><body><article><div class="ad"><p>${JUNK.repeat(10)}</p></div>
  <div class="entry"><p>The short real body.</p><p class="share">Share this</p></div></article></body></html>`;

let endpoint = '';
let server: http.Server;
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-refetch-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: true });
  ({ endpoint, server } = await startAgentControlTestServer());
  pageFetch.mockReset().mockImplementation(async () => new Response(PAGE, { headers: { 'content-type': 'text/html; charset=utf-8' } }));
});

afterEach(async () => {
  await closeAgentControlTestServer(server);
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

async function command(name: string, flags: Record<string, string>) {
  const built = buildAgentCliBody(`web-capture/${name}`, flags) as { body: unknown; ok: boolean };
  const response = await fetch(`${endpoint}/agent-control/v1/web-capture/${name}`, {
    body: JSON.stringify(built.body), headers: { Authorization: 'Bearer test-token', 'Content-Type': 'application/json' }, method: 'POST'
  });
  return { body: await readAgentControlTestResponseJson(response), status: response.status };
}

/** A subscription this computer fetches, with one post holding a body of `words` words. */
function addPost(words: number, feed = 'https://blog.example/feed', url = URL_A) {
  const sqlite = openFeedDatabase();
  const source = insertFeedSubscription(sqlite, { feedUrl: feed, siteUrl: null, title: feed });
  const [id] = ingestFeedItems(sqlite, { firstFetch: true, siteName: feed, sourceId: source.id, items: [{
    author: null, content: 'word '.repeat(words).trim(), contentKind: 'full', dedupKey: url, imageUrl: null, publishedAt: null,
    summary: null, title: 'Post', updatedAt: null, url, wordCount: words
  }] });
  return id!;
}

const post = (id: string) => getFeedItem(openFeedDatabase(), id)!;
const saveRule = (content = '.entry') => command('rules-save', { content_selector: content, remove_selector: '.share', scope: 'blog.example/posts' });

it('replaces a post by the shorter text its saved rule selects, and records it for sync', async () => {
  const id = addPost(500);
  openDatabaseConnection().sqlite.prepare("UPDATE sync_object_state SET sync_dirty = 0 WHERE object_type = 'feed_item'").run();
  await saveRule();
  const { body } = await command('refetch-post', { url: URL_A });
  expect(body).toMatchObject({
    id, rule: { scope: 'blog.example/posts', status: 'applied' }, status: 'updated', word_count: 4, word_count_before: 500
  });
  expect(post(id)).toMatchObject({ content: 'The short real body.', contentKind: 'full', wordCount: 4 });
  expect(openDatabaseConnection().sqlite.prepare("SELECT sync_dirty FROM sync_object_state WHERE object_type = 'feed_item' AND object_id = ?").get(id))
    .toEqual({ sync_dirty: 1 });

  const updatedAt = post(id).updatedAt;
  expect((await command('refetch-post', { id })).body).toMatchObject({ status: 'unchanged' });
  expect(post(id).updatedAt).toBe(updatedAt);

  // Without its rule the post goes back to what the default detection reads.
  await command('rules-delete', { scope: 'blog.example/posts' });
  expect((await command('refetch-post', { id })).body).toMatchObject({ rule: null, status: 'updated' });
  expect(post(id).content).toContain('Subscribe to our newsletter');
});

it('uses the rule for an ordinary full text request too, which without one still needs a longer page', async () => {
  const id = addPost(500);
  await expect(requestFeedItemFullText(id, true)).resolves.toEqual({ message: null, status: 'not_longer' });
  expect(post(id).wordCount).toBe(500);
  const other = addPost(500, 'https://news.example/feed', 'https://news.example/posts/b');
  await command('rules-save', { content_selector: '.entry', scope: 'news.example' });
  await expect(requestFeedItemFullText(other, true)).resolves.toMatchObject({ rule: { status: 'applied' }, status: 'updated' });
  expect(post(other).content).toContain('The short real body.');
});

it('keeps the post when its rule finds nothing and the default text is not longer', async () => {
  const id = addPost(500);
  await saveRule('.gone');
  expect((await command('refetch-post', { id })).body).toMatchObject({ rule: { status: 'missed' }, status: 'unchanged' });
  expect(post(id).wordCount).toBe(500);
});

it('refuses a post saved to the library, also while its page loads, and leaves its Topic alone', async () => {
  const id = addPost(30);
  await saveRule();
  let answer: (response: Response) => void = () => {};
  pageFetch.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
  const waiting = command('refetch-post', { id });
  await vi.waitFor(() => expect(pageFetch).toHaveBeenCalledTimes(1));
  // The library stays usable meanwhile: saving does not wait for the website.
  const { nodeId } = await saveFeedItemCommand(id, { textOnly: true });
  const topic = () => openDatabaseConnection().sqlite.prepare('SELECT * FROM nodes WHERE id = ?').get(nodeId);
  const before = topic();
  answer(new Response(PAGE, { headers: { 'content-type': 'text/html' } }));
  await expect(waiting).resolves.toEqual({ body: { error: 'post_in_library' }, status: 409 });
  await expect(command('refetch-post', { url: URL_A })).resolves.toEqual({ body: { error: 'post_in_library' }, status: 409 });
  expect(pageFetch).toHaveBeenCalledTimes(1);
  expect(topic()).toEqual(before);
  expect(post(id).wordCount).toBe(30);
});

it('names the posts when several subscriptions carry the page, and says why it cannot fetch', async () => {
  const ids = [addPost(30), addPost(30, 'https://planet.example/feed')];
  const { body } = await command('refetch-post', { url: URL_A });
  expect(body.status).toBe('several_posts');
  expect((body.posts as { id: string }[]).map(({ id }) => id).sort()).toEqual([...ids].sort());
  await expect(command('refetch-post', { id: 'missing' })).resolves.toEqual({ body: { error: 'post_not_found' }, status: 404 });
  expect(pageFetch).not.toHaveBeenCalled();

  pageFetch.mockResolvedValue(new Response('slow down', { headers: { 'retry-after': '90' }, status: 429 }));
  expect((await command('refetch-post', { id: ids[0]! })).body).toMatchObject({ status: 'rate_limited' });
  openFeedDatabase().prepare('DELETE FROM main.feed_subscriptions').run();
  expect((await command('refetch-post', { id: ids[0]! })).body).toEqual({ error: 'post_fetched_by_another_computer' });
  saveJsonSetting(FEED_FETCH_SETTINGS_KEY, { enabled: false });
  expect((await command('refetch-post', { id: ids[0]! })).body).toEqual({ error: 'feed_disabled' });
});
