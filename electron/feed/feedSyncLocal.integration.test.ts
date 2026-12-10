// @vitest-environment node
import { promises as fs } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it } from 'vitest';

import { readFeedHandoff, requestFeedHandoffAll } from '../../lib/core/feed/feedHandoff.js';
import {
  readFeedItemScrollRatio,
  readFeedItemScrollRatioPort,
  saveFeedItemProgress,
  saveFeedItemProgressPort
} from '../../lib/core/feed/feedItemProgress.js';
import { listFeedRemoteSources } from '../../lib/core/feed/feedRemoteSources.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { ingestFeedItems, insertFeedSubscription, setFeedItemState } from '../../lib/core/feed/feedStore.js';
import { feedUrlFingerprint, mergeFeedItemStates } from '../../lib/core/feed/feedSyncPayloads.js';
import { reconcileFeedSyncState } from '../../lib/core/feed/feedSyncReconcile.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';

import { createFeedTestMainDatabase } from './feedTestDatabase.testSupport.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

let root = '';
let sqlite: import('better-sqlite3').Database;

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-feed-sync-'));
  sqlite = new BetterSqlite3(path.join(root, 'foliole.db'));
  createFeedTestMainDatabase(sqlite);
  sqlite.exec(`INSERT INTO settings (key, value, updated_at) VALUES ('standalone_device_uuid', '"this-computer"', '2026-12-01T00:00:00.000Z')`);
  ensureFeedSidecar(sqlite, path.join(root, FEED_SIDECAR_FILE_NAME));
});

afterEach(async () => {
  sqlite.close();
  await fs.rm(root, { force: true, recursive: true });
});

function states(type: string) {
  return sqlite.prepare('SELECT object_id, deleted_at IS NOT NULL AS deleted, sync_dirty FROM sync_object_state WHERE object_type = ? ORDER BY object_id')
    .all(type) as { deleted: number; object_id: string; sync_dirty: number }[];
}

function post(index: number) {
  return { author: null, content: `Body ${index}`, contentKind: 'full' as const, dedupKey: `guid:${index}`, imageUrl: null,
    publishedAt: `2026-11-0${index}T00:00:00.000Z`, summary: null, title: `Post ${index}`, updatedAt: null, url: null, wordCount: 2 };
}

it('records every Feed change for sync and never the address in what other devices see', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [id] = ingestFeedItems(sqlite, { firstFetch: true, items: [post(1)], siteName: null, sourceId: source.id });
  setFeedItemState(sqlite, { field: 'read', itemIds: [id!], value: true });
  saveFeedItemProgress(sqlite, { itemId: id!, opened: true, scrollRatio: 0.25 });
  expect(states('feed_source')).toEqual([{ deleted: 0, object_id: source.id, sync_dirty: 1 }]);
  expect(states('feed_item')).toEqual([{ deleted: 0, object_id: id, sync_dirty: 1 }]);
  expect(states('feed_item_state')).toEqual([{ deleted: 0, object_id: id, sync_dirty: 1 }]);
  expect(states('feed_item_progress')).toEqual([{ deleted: 0, object_id: id, sync_dirty: 1 }]);
  expect(readFeedItemScrollRatio(sqlite, id!)).toBeCloseTo(0.25, 4);
  const projection = sqlite.prepare('SELECT * FROM feed.feed_sources').get() as Record<string, unknown>;
  expect(Object.values(projection)).not.toContain('https://example.com/feed');
  expect(projection).toMatchObject({ fetcher_device_key: 'this-computer', url_fingerprint: feedUrlFingerprint('https://example.com/feed') });
});

it('keeps the id of a subscription another computer fetched when the same address is subscribed here offline', () => {
  sqlite.prepare(`INSERT INTO feed.feed_sources (id, title, site_url, group_name, url_fingerprint, fetcher_device_key, fetcher_device_name)
    VALUES ('remote-source', 'Example', NULL, 'News', ?, 'gone-computer', 'Old Mac')`).run(feedUrlFingerprint('https://example.com/feed'));
  expect(listFeedRemoteSources(sqlite)).toEqual([expect.objectContaining({ fetcherDeviceName: 'Old Mac', fetcherGone: true, id: 'remote-source' })]);
  // Importing the OPML file from the old computer subscribes by address; the posts already synced stay attached.
  const claimed = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  expect(claimed.id).toBe('remote-source');
  expect(listFeedRemoteSources(sqlite)).toEqual([]);
  expect(sqlite.prepare('SELECT fetcher_device_key FROM feed.feed_sources WHERE id = ?').pluck().get('remote-source')).toBe('this-computer');
  // A different address gets a new id.
  expect(insertFeedSubscription(sqlite, { feedUrl: 'https://other.example/feed', siteUrl: null, title: 'Other' }).id).not.toBe('remote-source');
});

it('repairs sync records after the Feed database was lost or written before Feed synced', () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [kept, lost] = ingestFeedItems(sqlite, { firstFetch: true, items: [post(1), post(2)], siteName: null, sourceId: source.id });
  // A row whose record is missing, and a record whose row is missing.
  sqlite.prepare("DELETE FROM sync_object_state WHERE object_type = 'feed_item' AND object_id = ?").run(kept);
  sqlite.prepare('DELETE FROM feed.feed_items WHERE id = ?').run(lost);
  expect(reconcileFeedSyncState(sqlite)).toEqual({ dropped: 1, recorded: 1 });
  expect(states('feed_item').map((row) => row.object_id)).toEqual([kept]);
  expect(reconcileFeedSyncState(sqlite)).toEqual({ dropped: 0, recorded: 0 });
});

it('merges read and ignored field by field so neither overwrites the other', () => {
  const read = { ignored_changed_at: null, is_ignored: 0, is_read: 1, item_id: 'p', read_changed_at: '2026-12-01T00:00:01.000Z' };
  const ignored = { ignored_changed_at: '2026-12-01T00:00:02.000Z', is_ignored: 1, is_read: 0, item_id: 'p', read_changed_at: null };
  const merged = { ignored_changed_at: '2026-12-01T00:00:02.000Z', is_ignored: 1, is_read: 1, item_id: 'p', read_changed_at: '2026-12-01T00:00:01.000Z' };
  expect(mergeFeedItemStates(read, ignored)).toEqual(merged);
  expect(mergeFeedItemStates(ignored, read)).toEqual(merged);
  // Unread later wins over read earlier.
  const unread = { ...read, is_read: 0, read_changed_at: '2026-12-01T00:00:03.000Z' };
  expect(mergeFeedItemStates(merged, unread)).toMatchObject({ is_ignored: 1, is_read: 0 });
});

it('requests takeover for every active remote subscription at once while skipping left fetchers', () => {
  sqlite.exec(`CREATE TABLE IF NOT EXISTS sync_group_devices (device_identity_key TEXT, state TEXT);
    INSERT INTO sync_group_devices (device_identity_key, state) VALUES ('studio-mac', 'active'), ('old-mac', 'left');`);
  const insertRemote = sqlite.prepare(`INSERT INTO feed.feed_sources (id, title, site_url, group_name, url_fingerprint, fetcher_device_key, fetcher_device_name)
    VALUES (?, ?, NULL, ?, ?, ?, ?)`);
  insertRemote.run('s1', 'Feed One', 'News', feedUrlFingerprint('https://one.example/feed'), 'studio-mac', 'Studio Mac');
  insertRemote.run('s2', 'Feed Two', 'Tech', feedUrlFingerprint('https://two.example/feed'), 'studio-mac', 'Studio Mac');
  insertRemote.run('s3', 'Gone Feed', null, feedUrlFingerprint('https://gone.example/feed'), 'old-mac', 'Old Mac');

  expect(requestFeedHandoffAll(sqlite, { fetcherDeviceKey: 'studio-mac' }, '2026-12-10T00:00:00.000Z')).toBe(2);
  expect(readFeedHandoff(sqlite, 's1')).toMatchObject({ requester_key: 'this-computer', source_id: 's1', state: 'requested' });
  expect(readFeedHandoff(sqlite, 's2')).toMatchObject({ requester_key: 'this-computer', source_id: 's2', state: 'requested' });
  expect(readFeedHandoff(sqlite, 's3')).toBeNull();
  expect(states('feed_handoff').map((row) => row.object_id)).toEqual(['s1', 's2']);
  // Calling again while already requested is idempotent.
  expect(requestFeedHandoffAll(sqlite, { fetcherDeviceKey: 'studio-mac' }, '2026-12-10T00:01:00.000Z')).toBe(0);
  // Left fetcher cannot be handed over online.
  expect(() => requestFeedHandoffAll(sqlite, { fetcherDeviceKey: 'old-mac' })).toThrow(/No active remote subscriptions/);
});

it('reads and writes Feed reading progress through DbPort for mobile sync', async () => {
  const source = insertFeedSubscription(sqlite, { feedUrl: 'https://example.com/feed', siteUrl: null, title: 'Example' });
  const [id] = ingestFeedItems(sqlite, { firstFetch: true, items: [post(1)], siteName: null, sourceId: source.id });
  const port = createBetterSqliteDbPort(sqlite);
  expect(await readFeedItemScrollRatioPort(port, id!)).toBeNull();
  expect(await saveFeedItemProgressPort(port, { itemId: id!, opened: true, scrollRatio: 0.42 }, '2026-12-10T00:00:00.000Z')).toBe(true);
  expect(await readFeedItemScrollRatioPort(port, id!)).toBeCloseTo(0.42, 4);
  expect(states('feed_item_progress')).toEqual([{ deleted: 0, object_id: id, sync_dirty: 1 }]);
  // Saving the exact same position again is a no-op.
  expect(await saveFeedItemProgressPort(port, { itemId: id!, scrollRatio: 0.42 }, '2026-12-10T00:01:00.000Z')).toBe(false);
});
