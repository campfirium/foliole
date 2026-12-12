// @vitest-environment node
import { writeFileSync } from 'node:fs';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { attachFeedSidecarPort } from '../../../lib/core/feed/feedSidecarPort';
import { applyFeedMergedObject, applyFeedReplacedObject } from '../../../lib/core/feed/feedSyncApply';
import { feedBodyHash, feedSyncContentHash, type FeedSyncObjectType } from '../../../lib/core/feed/feedSyncPayloads';
import { feedTopicNodeIdFor } from '../../../lib/core/feed/feedTopicId';
import type { DbPort } from '../../../lib/core/sync/dbPort';
import type { SyncObjectRecord } from '../../../lib/core/sync/syncObjectRecord';

import {
  loadCompanionFeedItem,
  loadCompanionFeedItems,
  loadCompanionFeedSources,
  markAllCompanionFeedItemsRead,
  saveCompanionFeedItem,
  searchCompanionFeedPosts,
  setCompanionFeedItemsRead
} from './companion/runtime/companionFeed';
import { openCompanionImportTestDatabase } from './companion/runtime/companionImportSqlite.testSupport';

const scope = vi.hoisted(() => ({ port: null as DbPort | null }));
vi.mock('./companion/runtime/iosCompanionActiveDatabase', () => ({
  readIosCompanionDatabase: (task: (db: DbPort) => Promise<unknown>) => task(scope.port!),
  writeIosCompanionDatabase: (task: (db: DbPort) => Promise<unknown>) => task(scope.port!)
}));
vi.mock('./companion/sync/mutation/companionSyncMutationRevision', () => ({
  runCompanionSyncMutationTask: (task: () => Promise<unknown>) => task()
}));
vi.mock('./companionRuntimeCapabilities', () => ({
  getCompanionRuntimeCapability: () => ({ kind: 'browser-preview', platform: 'foliole-browser-preview' }),
  hasCompanionLocalDatabase: () => true
}));

const SOURCE_ID = 'source-1';
let close: (() => void) | null = null;

/** A phone library with its Feed file attached, as the database owner opens it. */
async function openPhone() {
  const opened = await openCompanionImportTestDatabase();
  close = opened.close;
  await opened.db.run("ATTACH DATABASE ':memory:' AS feed");
  await attachFeedSidecarPort(opened.db, 'unused');
  scope.port = opened.db;
  return opened.db;
}

function record(type: FeedSyncObjectType, id: string, payload: Record<string, unknown>, hashed = payload): SyncObjectRecord {
  return { content_hash: feedSyncContentHash(type, hashed), deleted_at: null, object_id: id, object_type: type,
    payload_json: JSON.stringify(payload), updated_at: '2026-12-08T00:00:00.000Z' };
}

function postRecord(id: string, title: string, content: string, sortAt: string) {
  const canonical = { author: null, body_blob_hash: feedBodyHash(content), content_kind: 'full', dedup_key: `guid:${id}`,
    fetched_at: sortAt, id, image_url: null, published_at: sortAt, site_name: 'Example', sort_at: sortAt, source_id: SOURCE_ID,
    summary: null, title, updated_at: sortAt, url: `https://example.com/${id}`, word_count: 3 };
  return record('feed_item', id, { ...canonical, content }, canonical);
}

/** What another device sends: the subscription projection, posts with bodies, and a read mark. */
async function receive(db: DbPort, posts: Array<[string, string, string, string]>) {
  await applyFeedReplacedObject(db, record('feed_source', SOURCE_ID, { fetcher_device_key: 'mac', fetcher_device_name: 'Mac',
    group_name: 'Tech', id: SOURCE_ID, site_url: 'https://example.com', title: 'Example', url_fingerprint: 'fp' }));
  for (const post of posts) await applyFeedReplacedObject(db, postRecord(...post));
}

beforeEach(() => { scope.port = null; });
afterEach(() => { close?.(); close = null; });

it('lists, reads, marks and saves posts that arrived by sync, recording each mark for sync back', async () => {
  const db = await openPhone();
  await receive(db, [
    ['post-old', 'Older post', 'An older body about gardens', '2026-12-01T00:00:00.000Z'],
    ['post-new', 'Newer post', 'A newer body about Rivers', '2026-12-02T00:00:00.000Z']
  ]);
  const state = { is_read: 1, item_id: 'post-old', read_changed_at: '2026-12-08T01:00:00.000Z' };
  expect(await applyFeedMergedObject(db, record('feed_item_state', 'post-old', state))).not.toBeNull();

  expect(await loadCompanionFeedSources()).toEqual([expect.objectContaining({ id: SOURCE_ID, groupName: 'Tech', title: 'Example', unreadCount: 1 })]);
  expect((await loadCompanionFeedItems({ filter: 'all' })).map((item) => item.id)).toEqual(['post-new', 'post-old']);
  expect((await loadCompanionFeedItems({ filter: 'unread' })).map((item) => item.id)).toEqual(['post-new']);
  expect((await loadCompanionFeedItems({ filter: 'all', groupName: 'Tech' }))).toHaveLength(2);
  expect((await loadCompanionFeedItems({ filter: 'all', query: 'rivers' })).map((item) => item.id)).toEqual(['post-new']);
  expect(await loadCompanionFeedItem('post-new')).toMatchObject({ content: 'A newer body about Rivers', isRead: false, libraryState: 'none' });

  // A mark made on the phone is queued for sync back.
  expect(await setCompanionFeedItemsRead(['post-old'], false)).toEqual(['post-old']);
  const dirty = await db.query<{ object_id: string; sync_dirty: number }>(
    "SELECT object_id, sync_dirty FROM sync_object_state WHERE object_type = 'feed_item_state'");
  expect(dirty).toEqual([{ object_id: 'post-old', sync_dirty: 1 }]);
  expect(await setCompanionFeedItemsRead(['post-old'], false)).toEqual([]);
  expect(await setCompanionFeedItemsRead(['post-old'], true)).toEqual(['post-old']);

  expect(await markAllCompanionFeedItemsRead({ filter: 'unread', sourceId: SOURCE_ID })).toEqual(['post-new']);
  expect(await loadCompanionFeedSources()).toEqual([expect.objectContaining({ unreadCount: 0 })]);

  // Saving makes the post's own Topic in the Inbox; saving again opens it instead of making another.
  expect(await saveCompanionFeedItem('post-new')).toEqual({ nodeId: feedTopicNodeIdFor('post-new'), status: 'created' });
  expect(await saveCompanionFeedItem('post-new')).toEqual({ nodeId: feedTopicNodeIdFor('post-new'), status: 'already_saved' });
  expect(await loadCompanionFeedItem('post-new')).toMatchObject({ libraryState: 'saved' });
  expect((await loadCompanionFeedItems({ filter: 'saved' })).map((item) => item.id)).toEqual(['post-new']);
  const [node] = await db.query<{ content: string; kind: string }>('SELECT kind, content FROM nodes WHERE id = ?', [feedTopicNodeIdFor('post-new')]);
  expect(node).toMatchObject({ kind: 'topic' });
  expect(node!.content).toContain('source_url: https://example.com/post-new');
});

it('finds unsaved posts for the library search and leaves saved ones to their Topic', async () => {
  const db = await openPhone();
  await receive(db, [
    ['post-a', 'Rivers of Europe', 'Long reads about gardens and rivers', '2026-12-01T00:00:00.000Z'],
    ['post-b', 'Gardens', 'Planting beds near the rivers', '2026-12-02T00:00:00.000Z'],
    ['post-c', 'Cooking', 'Nothing relevant here', '2026-12-03T00:00:00.000Z']
  ]);
  const hits = await searchCompanionFeedPosts(db, 'rivers');
  expect(hits.map((hit) => hit.itemId)).toEqual(['post-b', 'post-a']);
  expect(hits[0]).toMatchObject({ siteName: 'Example', sourceId: SOURCE_ID, title: 'Gardens' });
  expect(hits[0]!.excerpt).toContain('rivers');
  // Every term must be present, in the title or the body.
  expect((await searchCompanionFeedPosts(db, 'gardens rivers')).map((hit) => hit.itemId)).toEqual(['post-b', 'post-a']);
  expect(await searchCompanionFeedPosts(db, 'gardens cooking')).toEqual([]);
  // Operators are not matched against posts, like the computers' search.
  expect(await searchCompanionFeedPosts(db, 'rivers OR gardens')).toEqual([]);
  expect(await searchCompanionFeedPosts(db, '   ')).toEqual([]);

  // Saved as a live Topic: the Topic answers, not the post.
  await saveCompanionFeedItem('post-b');
  expect((await searchCompanionFeedPosts(db, 'rivers')).map((hit) => hit.itemId)).toEqual(['post-a']);
  // In the trash: the post answers again.
  await db.run('UPDATE nodes SET deleted_at = ? WHERE id = ?', ['2026-12-09T00:00:00.000Z', feedTopicNodeIdFor('post-b')]);
  expect((await searchCompanionFeedPosts(db, 'rivers')).map((hit) => hit.itemId)).toEqual(['post-b', 'post-a']);
});

it('searches no posts when the Feed file is not attached', async () => {
  const opened = await openCompanionImportTestDatabase();
  close = opened.close;
  expect(await searchCompanionFeedPosts(opened.db, 'rivers')).toEqual([]);
});

it('reads nothing when the Feed file is not attached, leaving the library usable', async () => {
  const opened = await openCompanionImportTestDatabase();
  close = opened.close;
  scope.port = opened.db;
  expect(await loadCompanionFeedSources()).toEqual([]);
  expect(await loadCompanionFeedItems({ filter: 'all', query: 'x' })).toEqual([]);
  expect(await loadCompanionFeedItem('missing')).toBeNull();
});

it('measures the Feed search over ten thousand posts', async () => {
  const db = await openPhone();
  // Bodies around the measured median Feed article (~6.8KB); one post in a hundred mentions the term.
  const filler = 'lorem ipsum dolor sit amet consectetur adipiscing elit '.repeat(125);
  await db.transaction(async (tx) => {
    for (let index = 0; index < 10_000; index += 1) {
      const id = `post-${String(index).padStart(5, '0')}`;
      const at = new Date(Date.UTC(2026, 0, 1) + index * 60_000).toISOString();
      await tx.run(`INSERT INTO feed.feed_items (id, source_id, title, content, content_kind, fetched_at, updated_at, sort_at, topic_node_id)
        VALUES (?, ?, ?, ?, 'full', ?, ?, ?, ?)`, [id, SOURCE_ID, `Post ${index}`,
        index % 100 === 0 ? `${filler} Needle mention` : filler, at, at, at, feedTopicNodeIdFor(id)]);
    }
  });
  const timings: number[] = [];
  let hits = 0;
  for (let run = 0; run < 5; run += 1) {
    const started = performance.now();
    hits = (await loadCompanionFeedItems({ filter: 'all', query: 'needle', limit: 2000 })).length;
    timings.push(performance.now() - started);
  }
  timings.sort((left, right) => left - right);
  const line = `[feed-search] 10000 posts, median ${timings[2]!.toFixed(1)} ms, max ${timings[4]!.toFixed(1)} ms`;
  // Passing tests run silent; set the variable to keep the measurement.
  if (process.env.FEED_SEARCH_MEASURE_OUT) writeFileSync(process.env.FEED_SEARCH_MEASURE_OUT, `${line}\n`, { flag: 'a' });
  expect(hits).toBe(100);
  expect(timings[2]).toBeLessThan(3000);
}, 120_000);

it('turns ignored posts into read ones when the phone upgrades its Feed file', async () => {
  const db = await openPhone();
  await receive(db, [['post-old', 'Older post', 'An older body', '2026-12-01T00:00:00.000Z']]);
  await db.run("INSERT INTO feed.feed_item_state (item_id, is_ignored, ignored_changed_at) VALUES ('post-old', 1, '2026-12-02T00:00:00.000Z')");
  await db.run('PRAGMA feed.user_version = 5');

  await attachFeedSidecarPort(db, 'unused');

  expect(await loadCompanionFeedItems({ filter: 'unread' })).toEqual([]);
  expect(await loadCompanionFeedItems({ filter: 'all' })).toEqual([expect.objectContaining({ id: 'post-old', isRead: true })]);
  expect(await db.query("SELECT sync_dirty FROM sync_object_state WHERE object_type = 'feed_item_state'")).toEqual([{ sync_dirty: 1 }]);
});
