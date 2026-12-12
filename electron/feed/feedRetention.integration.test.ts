// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { compactFeedItems } from '../../lib/core/feed/feedRetention.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  ingestFeedItems, insertFeedSubscription, listFeedAutoFullTextCandidates, listFeedItems, replaceFeedItemWithFullText,
  setFeedItemsRead
} from '../../lib/core/feed/feedStore.js';
import { feedTopicNodeIdFor } from '../../lib/core/feed/feedTopicId.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

const NOW = '2026-12-12T00:00:00.000Z';
const LONG = 'The long body of an old article. '.repeat(100);
let root = '';
let sqlite: import('better-sqlite3').Database;

function post(index: number, publishedAt: string, summary: string | null = null) {
  return { author: null, content: `${LONG} marker${index}`, contentKind: 'full' as const, dedupKey: `guid:${index}`, imageUrl: null,
    publishedAt, summary, title: `Post ${index}`, updatedAt: null, url: `https://example.com/${index}`, wordCount: 600 };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-retention-'));
  sqlite = new BetterSqlite3(path.join(root, 'library.db'));
  createFeedTestMainDatabase(sqlite);
  sqlite.exec(`INSERT INTO settings (key, value, updated_at) VALUES ('standalone_device_uuid', '"this-computer"', '2026-12-01T00:00:00.000Z')`);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

function seed() {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  // Posts 0-4 are a year and a half old; 5 is recent.
  const ids = ingestFeedItems(sqlite, { firstFetch: true, limit: 50, siteName: null, sourceId: source.id, items: [
    post(0, '2025-06-01T00:00:00.000Z'), post(1, '2025-06-02T00:00:00.000Z'), post(2, '2025-06-03T00:00:00.000Z'),
    post(3, '2025-06-04T00:00:00.000Z', 'A short summary of post three.'), post(4, '2025-06-05T00:00:00.000Z'),
    post(5, '2026-12-01T00:00:00.000Z')
  ] });
  // ingest returns newest first; map back by marker so each case is explicit.
  const byIndex = (index: number) => (sqlite.prepare('SELECT id FROM feed.feed_items WHERE title = ?').get(`Post ${index}`) as { id: string }).id;
  return { byIndex, ids, source };
}

it('shortens only old, read posts nobody saved, keeps them findable by title, and records the change for sync', () => {
  const { byIndex } = seed();
  setFeedItemsRead(sqlite, { itemIds: [byIndex(0), byIndex(1), byIndex(3), byIndex(4), byIndex(5)], value: true, now: '2025-07-01T00:00:00.000Z' });
  // Post 2 stays unread; post 1 is saved as a Topic; post 4 was read only last week; post 5 is recent.
  sqlite.prepare('INSERT INTO nodes (id, deleted_at) VALUES (?, NULL)').run(feedTopicNodeIdFor(byIndex(1)));
  setFeedItemsRead(sqlite, { itemIds: [byIndex(4)], value: false, now: '2025-07-02T00:00:00.000Z' });
  setFeedItemsRead(sqlite, { itemIds: [byIndex(4)], value: true, now: '2026-12-05T00:00:00.000Z' });
  sqlite.exec('DELETE FROM sync_object_state');

  expect(compactFeedItems(sqlite, { now: NOW })).toBe(2);
  const row = (index: number) => sqlite.prepare('SELECT content, content_kind, compacted_at, body_hash, title FROM feed.feed_items WHERE id = ?')
    .get(byIndex(index)) as { compacted_at: string | null; content: string; content_kind: string };
  expect(row(0).content.length).toBeLessThanOrEqual(500);
  expect(row(0)).toMatchObject({ compacted_at: NOW, content_kind: 'summary' });
  expect(row(3).content).toBe('A short summary of post three.');
  for (const index of [1, 2, 4, 5]) expect(row(index).compacted_at, `post ${index}`).toBeNull();
  // The post, its read mark and its title search survive; the old body text no longer matches.
  expect(listFeedItems(sqlite, { query: 'post 0' }).map((item) => item.id)).toEqual([byIndex(0)]);
  expect(listFeedItems(sqlite, { query: 'marker0' })).toEqual([]);
  expect(listFeedItems(sqlite, { query: 'marker2' }).map((item) => item.id)).toEqual([byIndex(2)]);
  expect(sqlite.prepare("SELECT COUNT(*) AS n FROM sync_object_state WHERE object_type = 'feed_item'").get()).toEqual({ n: 2 });
  // Nothing more to do, and automatic full text leaves shortened posts alone.
  expect(compactFeedItems(sqlite, { now: NOW })).toBe(0);
  expect(listFeedAutoFullTextCandidates(sqlite, (sqlite.prepare('SELECT source_id FROM feed.feed_items LIMIT 1').get() as { source_id: string }).source_id))
    .not.toContain(byIndex(0));
});

it('does nothing when retention is off, and restores a post when its full text is fetched again', () => {
  const { byIndex } = seed();
  setFeedItemsRead(sqlite, { itemIds: [byIndex(0)], value: true, now: '2025-07-01T00:00:00.000Z' });
  expect(compactFeedItems(sqlite, { months: 0, now: NOW })).toBe(0);
  expect(compactFeedItems(sqlite, { now: NOW })).toBe(1);
  expect(replaceFeedItemWithFullText(sqlite, { content: `${LONG} fresh`, itemId: byIndex(0), wordCount: 600 })).toBe(true);
  expect(sqlite.prepare('SELECT compacted_at, content_kind FROM feed.feed_items WHERE id = ?').get(byIndex(0))).toEqual({ compacted_at: null, content_kind: 'full' });
  expect(listFeedItems(sqlite, { query: 'fresh' }).map((item) => item.id)).toEqual([byIndex(0)]);
});

it('does not touch posts of subscriptions this computer does not fetch', () => {
  const { byIndex, source } = seed();
  setFeedItemsRead(sqlite, { itemIds: [byIndex(0)], value: true, now: '2025-07-01T00:00:00.000Z' });
  sqlite.prepare('DELETE FROM feed_subscriptions WHERE id = ?').run(source.id);
  expect(compactFeedItems(sqlite, { now: NOW })).toBe(0);
});
