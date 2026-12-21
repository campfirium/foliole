// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { FEED_MARK_READ_BATCH } from '../../lib/core/feed/feedItemQueries.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  countFeedItemsBySource,
  FEED_FIRST_FETCH_LIMIT,
  getFeedItem,
  ingestFeedItems,
  insertFeedSubscription,
  countUnreadFeedItems,
  listFeedItems,
  listFeedSubscriptions,
  markFeedItemsRead,
  searchFeedItemCandidates,
  setFeedItemsRead
} from '../../lib/core/feed/feedStore.js';
import { FEED_SYNC_PAYLOAD_SQL, feedSyncContentHash } from '../../lib/core/feed/feedSyncPayloads.js';
import { feedTopicNodeIdFor } from '../../lib/core/feed/feedTopicId.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

function item(index: number): NormalizedFeedItem {
  const day = String(1 + (index % 28)).padStart(2, '0');
  const month = String(1 + Math.floor(index / 28)).padStart(2, '0');
  return {
    dedupKey: `guid:post-${index}`,
    url: `https://example.com/${index}`,
    title: `Post ${index}`,
    author: null,
    publishedAt: `2025-${month}-${day}T00:00:00.000Z`,
    updatedAt: null,
    summary: `Summary ${index}`,
    imageUrl: null,
    content: `Body ${index}`,
    contentKind: 'full',
    wordCount: 2
  };
}

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-store-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { recursive: true, force: true });
});

it('reads the subscription home page with a single post, and nothing once the subscription is gone', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: 'https://example.com/', title: 'Example' });
  const [id] = ingestFeedItems(sqlite, { firstFetch: false, items: [item(1)], siteName: 'Example', sourceId: source.id });
  expect(getFeedItem(sqlite, id!)).toMatchObject({ siteUrl: 'https://example.com/' });
  sqlite.prepare('DELETE FROM feed.feed_sources WHERE id = ?').run(source.id);
  expect(getFeedItem(sqlite, id!)?.siteUrl).toBeNull();
});

it('keeps categories as tags and leaves them out of the sync payload when a post has none', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  // Newest first: the untagged post (2) comes back before the tagged one (1).
  const [plain, tagged] = ingestFeedItems(sqlite, { firstFetch: false, items: [{ ...item(1), categories: ['a', 'b'] }, item(2)], siteName: 'Example', sourceId: source.id });
  const payload = (id: string) => JSON.parse((sqlite.prepare(FEED_SYNC_PAYLOAD_SQL.feed_item).get(id) as { payload_json: string }).payload_json) as Record<string, unknown>;
  expect(payload(tagged!)).toMatchObject({ tags_json: '["a","b"]' });
  expect('tags_json' in payload(plain!)).toBe(false);
  expect(getFeedItem(sqlite, tagged!)?.tags).toEqual(['a', 'b']);
  expect(getFeedItem(sqlite, plain!)?.tags).toEqual([]);
});

it('keeps only the newest 20 posts of a new subscription and never revives older ones', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const all = Array.from({ length: 30 }, (_, index) => item(index));
  const first = ingestFeedItems(sqlite, { firstFetch: true, items: all, siteName: 'Example', sourceId: source.id });
  expect(first).toHaveLength(FEED_FIRST_FETCH_LIMIT);
  const titles = listFeedItems(sqlite).map((entry) => entry.title);
  expect(titles[0]).toBe('Post 29');
  expect(titles).not.toContain('Post 9');

  // Same feed again plus one new post: only the new post arrives.
  const second = ingestFeedItems(sqlite, { firstFetch: false, items: [...all, item(30)], siteName: 'Example', sourceId: source.id });
  expect(second).toHaveLength(1);
  expect(getFeedItem(sqlite, second[0]!)).toMatchObject({ title: 'Post 30', content: 'Body 30', siteName: 'Example' });
});

it('lists from the oldest post when asked, even past the limit', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: false, items: Array.from({ length: 10 }, (_, index) => item(index)), siteName: 'Example', sourceId: source.id });
  expect(listFeedItems(sqlite, { limit: 3 }).map((entry) => entry.title)).toEqual(['Post 9', 'Post 8', 'Post 7']);
  expect(listFeedItems(sqlite, { limit: 3, order: 'asc' }).map((entry) => entry.title)).toEqual(['Post 0', 'Post 1', 'Post 2']);
});

it('dedups within a subscription only, and within one batch', () => {
  const a = insertFeedSubscription(sqlite, { feedUrl: 'https://a.example/feed', now: '2026-01-01T00:00:00.000Z', siteUrl: null, title: 'A' });
  const b = insertFeedSubscription(sqlite, { feedUrl: 'https://b.example/feed', now: '2026-01-01T00:00:01.000Z', siteUrl: null, title: 'B' });
  expect(ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), item(1)], siteName: null, sourceId: a.id })).toHaveLength(1);
  expect(ingestFeedItems(sqlite, { firstFetch: false, items: [item(1)], siteName: null, sourceId: b.id })).toHaveLength(1);
  expect(listFeedSubscriptions(sqlite).map((source) => source.title)).toEqual(['A', 'B']);
});

it('keeps subscriptions in library backups but leaves feed articles out', async () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: true, items: [item(1)], siteName: null, sourceId: source.id });
  const backupPath = path.join(root, 'backup.db');
  await sqlite.backup(backupPath);
  const backup = new BetterSqlite3(backupPath, { readonly: true });
  try {
    const tables = (backup.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[])
      .map((row) => row.name);
    expect(tables).toContain('feed_subscriptions');
    expect(tables).not.toContain('feed_items');
    expect(tables).not.toContain('feed_item_dedup');
  } finally {
    backup.close();
  }
});

it('re-attaches an existing sidecar without rebuilding it', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: true, items: [item(1)], siteName: null, sourceId: source.id });
  sqlite.close();
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  expect(listFeedItems(sqlite)).toHaveLength(1);
});

it('filters by read and library state, keeping opened posts listed until the filter changes', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const ids = ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), item(2), item(3), item(4)], siteName: null, sourceId: source.id });
  const [p1, p2, p3, p4] = ids as [string, string, string, string];
  expect(countUnreadFeedItems(sqlite)).toEqual({ [source.id]: 4 });

  expect(setFeedItemsRead(sqlite, { itemIds: [p1, p1], value: true })).toEqual([p1]);
  expect(setFeedItemsRead(sqlite, { itemIds: [p1], value: true })).toEqual([]);
  const unread = (keepIds?: string[]) => listFeedItems(sqlite, { filter: 'unread', ...(keepIds ? { keepIds } : {}) }).map((entry) => entry.id);
  expect(unread().sort()).toEqual([p2, p3, p4].sort());
  // The post just opened stays in the unread list while its scope is unchanged.
  expect(unread([p1]).sort()).toEqual([p1, p2, p3, p4].sort());
  // Saved is derived from the Topic the post becomes; trashing it shows as trash.
  const topicId = feedTopicNodeIdFor(p3);
  sqlite.prepare('INSERT INTO nodes (id, deleted_at) VALUES (?, NULL)').run(topicId);
  expect(getFeedItem(sqlite, p3)).toMatchObject({ libraryState: 'saved', topicNodeId: topicId });
  expect(listFeedItems(sqlite, { filter: 'saved' }).map((entry) => entry.id)).toEqual([p3]);
  sqlite.prepare("UPDATE nodes SET deleted_at = '2026-12-08T00:00:00.000Z' WHERE id = ?").run(topicId);
  expect(getFeedItem(sqlite, p3)?.libraryState).toBe('trash');

  expect(markFeedItemsRead(sqlite, { sourceId: source.id }).sort()).toEqual([p2, p3, p4].sort());
  expect(countUnreadFeedItems(sqlite)).toEqual({});
});

it('reports the post count of each subscription and the publish time of its newest post, not when it was fetched', () => {
  const active = insertFeedSubscription(sqlite, { feedUrl: 'https://a.example/feed', now: '2026-01-01T00:00:00.000Z', siteUrl: null, title: 'Active' });
  const quiet = insertFeedSubscription(sqlite, { feedUrl: 'https://b.example/feed', now: '2026-01-01T00:00:01.000Z', siteUrl: null, title: 'Quiet' });
  const empty = insertFeedSubscription(sqlite, { feedUrl: 'https://c.example/feed', now: '2026-01-01T00:00:02.000Z', siteUrl: null, title: 'Empty' });
  ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), item(2)], now: '2026-12-09T00:00:00.000Z', siteName: null, sourceId: active.id });
  ingestFeedItems(sqlite, { firstFetch: false, items: [{ ...item(3), publishedAt: '2021-05-01T00:00:00.000Z' }], now: '2026-12-09T00:00:00.000Z', siteName: null, sourceId: quiet.id });
  const stats = countFeedItemsBySource(sqlite);
  expect(stats[active.id]).toEqual({ count: 2, latestAt: '2025-01-03T00:00:00.000Z' });
  expect(stats[quiet.id]).toEqual({ count: 1, latestAt: '2021-05-01T00:00:00.000Z' });
  expect(stats[empty.id]).toBeUndefined();
});

it('searches titles and full text case-insensitively', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), { ...item(2), content: 'About Spaced Repetition' }], siteName: null, sourceId: source.id });
  expect(listFeedItems(sqlite, { query: 'spaced rep' }).map((entry) => entry.title)).toEqual(['Post 2']);
  expect(listFeedItems(sqlite, { query: 'POST 1' }).map((entry) => entry.title)).toEqual(['Post 1']);
});

it('offers global search only posts that are not already a live Topic', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const posts = [1, 2, 3, 4].map((index) => ({ ...item(index), content: `Notes on Retrieval practice ${index}` }));
  ingestFeedItems(sqlite, { firstFetch: false, items: posts, siteName: 'Site', sourceId: source.id });
  const idOf = (title: string) => listFeedItems(sqlite, { filter: 'all' }).find((entry) => entry.title === title)!.id;
  const [p1, , p3, p4] = ['Post 1', 'Post 2', 'Post 3', 'Post 4'].map(idOf) as [string, string, string, string];
  sqlite.prepare('INSERT INTO nodes (id, deleted_at) VALUES (?, NULL)').run(feedTopicNodeIdFor(p3));
  sqlite.prepare("INSERT INTO nodes (id, deleted_at) VALUES (?, '2026-12-08T00:00:00.000Z')").run(feedTopicNodeIdFor(p4));
  const hits = searchFeedItemCandidates(sqlite, 'RETRIEVAL');
  // Saved (3) is left out; a Topic in the trash (4) no longer answers for the post.
  expect(hits.map((hit) => hit.title)).toEqual(['Post 4', 'Post 2', 'Post 1']);
  expect(hits[2]).toMatchObject({ content: 'Notes on Retrieval practice 1', id: p1, siteName: 'Site', sourceId: source.id });
  expect(searchFeedItemCandidates(sqlite, '  ')).toEqual([]);
});

it('upgrades a version 1 sidecar by assigning each post its Topic id', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [id] = ingestFeedItems(sqlite, { firstFetch: false, items: [item(1)], siteName: null, sourceId: source.id });
  // Reduce the sidecar back to its version 1 shape.
  sqlite.exec(`DROP INDEX feed.idx_feed_items_topic; ALTER TABLE feed.feed_items DROP COLUMN topic_node_id;
    DROP TABLE feed.feed_item_state; ALTER TABLE feed.feed_items DROP COLUMN body_hash; ALTER TABLE feed.feed_items DROP COLUMN dedup_key; ALTER TABLE feed.feed_items DROP COLUMN tags_json;
    DROP TABLE feed.feed_sources; DROP TABLE feed.feed_item_progress; DROP TABLE feed.feed_handoffs; PRAGMA feed.user_version = 1`);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
  expect(getFeedItem(sqlite, id!)?.topicNodeId).toBe(feedTopicNodeIdFor(id!));
  const row = sqlite.prepare('SELECT topic_node_id FROM feed.feed_items WHERE id = ?').get(id) as { topic_node_id: string };
  expect(row.topic_node_id).toBe(feedTopicNodeIdFor(id!));
  // Version 3 backfills what a computer taking over fetching needs: body hash and dedup key.
  const synced = sqlite.prepare('SELECT body_hash, dedup_key FROM feed.feed_items WHERE id = ?').get(id) as { body_hash: string; dedup_key: string };
  expect(synced.body_hash).toBeTruthy();
  expect(synced.dedup_key).toBeTruthy();
});

it('turns ignored posts into read ones when the sidecar upgrades, with sync records that match the new rows', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [ignored, kept] = ingestFeedItems(sqlite, { firstFetch: false, items: [item(1), item(2)], siteName: null, sourceId: source.id }) as [string, string];
  sqlite.prepare("INSERT INTO feed.feed_item_state (item_id, is_ignored, ignored_changed_at) VALUES (?, 1, '2026-12-01T00:00:02.000Z')").run(ignored);
  setFeedItemsRead(sqlite, { itemIds: [kept], value: true });
  // Records as the previous version left them: delivered, and hashed over the ignore fields.
  const record = sqlite.prepare(`INSERT OR REPLACE INTO sync_object_state
    (object_type, object_id, state_seq, content_hash, last_modified_by_host_name, updated_at, sync_dirty)
    VALUES ('feed_item_state', ?, ?, 'old-hash', 'local-feed', '2026-12-01T00:00:02.000Z', 0)`);
  record.run(ignored, 9001);
  record.run(kept, 9002);
  sqlite.pragma('feed.user_version = 5');

  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));

  expect(listFeedItems(sqlite, { filter: 'unread' })).toEqual([]);
  expect(listFeedItems(sqlite, { filter: 'all' }).map((entry) => entry.id)).toContain(ignored);
  const row = sqlite.prepare('SELECT read_changed_at FROM feed.feed_item_state WHERE item_id = ?').get(ignored);
  expect(row).toEqual({ read_changed_at: '2026-12-01T00:00:02.000Z' });
  const state = (id: string) => sqlite.prepare(
    "SELECT content_hash, sync_dirty FROM sync_object_state WHERE object_type = 'feed_item_state' AND object_id = ?").get(id);
  const hashOf = (id: string) => feedSyncContentHash('feed_item_state', JSON.parse((sqlite.prepare(
    FEED_SYNC_PAYLOAD_SQL.feed_item_state).get(id) as { payload_json: string }).payload_json) as Record<string, unknown>);
  // The converted post is sent again; the other is only rehashed and stays delivered.
  expect(state(ignored)).toEqual({ content_hash: hashOf(ignored), sync_dirty: 1 });
  expect(state(kept)).toEqual({ content_hash: hashOf(kept), sync_dirty: 0 });
  expect(sqlite.pragma('feed.user_version', { simple: true })).toBe(8);
});

it('lists any number of posts, and marks every unread post read however many, or those below one, saved ones too', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const items = Array.from({ length: FEED_MARK_READ_BATCH + 3 }, (_, index) => ({
    ...item(index), publishedAt: new Date(Date.UTC(2025, 0, 1) + index * 60_000).toISOString()
  }));
  // One fetch takes in a bounded number of posts, so the list is built over many.
  for (let start = 0; start < items.length; start += 50) {
    ingestFeedItems(sqlite, { firstFetch: false, items: items.slice(start, start + 50), siteName: null, sourceId: source.id });
  }
  const titles = (query: Parameters<typeof listFeedItems>[1]) => listFeedItems(sqlite, query).map((entry) => entry.title);
  const newest = listFeedItems(sqlite, { limit: 3 });
  expect(newest.map((entry) => entry.title)).toEqual([`Post ${items.length - 1}`, `Post ${items.length - 2}`, `Post ${items.length - 3}`]);
  expect(titles({ after: newest[0]!.id, limit: 2 })).toEqual([`Post ${items.length - 2}`, `Post ${items.length - 3}`]);
  expect(titles({ after: newest[0]!.id, limit: 1, order: 'asc' })).toEqual([]);
  expect(listFeedItems(sqlite, { filter: 'unread', limit: items.length * 2 })).toHaveLength(items.length);
  // Every post saved: a saved list is marked read past one batch as well.
  const all = listFeedItems(sqlite, { limit: items.length });
  for (const entry of all) sqlite.prepare('INSERT INTO nodes (id, deleted_at) VALUES (?, NULL)').run(feedTopicNodeIdFor(entry.id));
  expect(markFeedItemsRead(sqlite, { filter: 'saved' })).toHaveLength(items.length);
  setFeedItemsRead(sqlite, { itemIds: all.map((entry) => entry.id), value: false });

  expect(markFeedItemsRead(sqlite, { after: newest[0]!.id, filter: 'all' })).toHaveLength(items.length - 1);
  expect(countUnreadFeedItems(sqlite)).toEqual({ [source.id]: 1 });
  expect(markFeedItemsRead(sqlite, { filter: 'all' })).toEqual([newest[0]!.id]);
});
