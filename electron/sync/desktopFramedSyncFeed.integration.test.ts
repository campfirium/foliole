// @vitest-environment node
import { existsSync, promises as fs } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';
import { expect, it } from 'vitest';

import { processFeedHandoffs, requestFeedHandoffAll } from '../../lib/core/feed/feedHandoff.js';
import { readFeedItemScrollRatio, saveFeedItemProgress } from '../../lib/core/feed/feedItemProgress.js';
import { saveFeedItemToLibrary } from '../../lib/core/feed/feedLibrarySave.js';
import { listFeedRemoteSources } from '../../lib/core/feed/feedRemoteSources.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  getFeedItem,
  getFeedSubscription,
  ingestFeedItems,
  insertFeedSubscription,
  replaceFeedItemWithFullText,
  setFeedItemsRead,
  updateFeedSubscription
} from '../../lib/core/feed/feedStore.js';
import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';
import { compareFramedSyncDatabaseInventories } from '../../lib/core/sync/framedSyncDatabaseDifference.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';

import { readFixtureInventory, reconnectFixturePeer } from './desktopFramedSyncPublicationRecovery.testSupport.js';
import { createDesktopFramedSyncTwoProcessFixture, type DesktopFramedSyncFixtureSnapshot } from './desktopFramedSyncTwoProcess.testSupport.js';

const FEED_URL = 'https://example.com/feed';
const SECOND_FEED_URL = 'https://second.example/feed';

function post(index: number): NormalizedFeedItem {
  return {
    author: null, content: `Body of post ${index}`, contentKind: 'full', dedupKey: `guid:post-${index}`, imageUrl: null,
    publishedAt: `2026-11-0${index}T00:00:00.000Z`, summary: null, title: `Post ${index}`, updatedAt: null,
    url: `https://example.com/${index}`, wordCount: 4,
    ...(index === 1 ? { categories: ['news', 'rust'] } : {})
  };
}

/** Opens a computer's library the way the app does for Feed: library database with the Feed database attached beside it. */
function openLibrary(snapshot: DesktopFramedSyncFixtureSnapshot) {
  const sqlite = new Database(snapshot.databasePath);
  sqlite.pragma('busy_timeout = 10000');
  ensureFeedSidecar(sqlite, path.join(path.dirname(snapshot.databasePath), FEED_SIDECAR_FILE_NAME));
  return sqlite;
}

function withLibrary<T>(snapshot: DesktopFramedSyncFixtureSnapshot, run: (sqlite: Database.Database) => T): T {
  const sqlite = openLibrary(snapshot);
  try { return run(sqlite); } finally { sqlite.close(); }
}

async function withLibraryAsync<T>(snapshot: DesktopFramedSyncFixtureSnapshot, run: (sqlite: Database.Database) => Promise<T>) {
  const sqlite = openLibrary(snapshot);
  try { return await run(sqlite); } finally { sqlite.close(); }
}

function feedRows(snapshot: DesktopFramedSyncFixtureSnapshot) {
  return withLibrary(snapshot, (sqlite) => ({
    handoffs: sqlite.prepare('SELECT source_id FROM feed.feed_handoffs').all(),
    items: sqlite.prepare('SELECT id, source_id, title, content, body_hash, dedup_key, tags_json FROM feed.feed_items ORDER BY title').all(),
    progress: sqlite.prepare('SELECT item_id, payload_json FROM feed.feed_item_progress ORDER BY item_id').all(),
    sources: sqlite.prepare('SELECT id, title, group_name, url_fingerprint, fetcher_device_name FROM feed.feed_sources').all(),
    states: sqlite.prepare('SELECT item_id, is_read FROM feed.feed_item_state ORDER BY item_id').all()
  }));
}


const readStates = (...ids: string[]) => [...ids].sort().map((id) => ({ is_read: 1, item_id: id }));

type Computers = Readonly<{ a: DesktopFramedSyncFixtureSnapshot; b: DesktopFramedSyncFixtureSnapshot; sync: () => Promise<void> }>;

/** A subscribes and fetches. Nothing Feed-related is opened on either computer: data lands without the Feed view. */
async function subscribeAndFetch({ a, b, sync }: Computers) {
  const { itemIds, sourceId } = withLibrary(a, (sqlite) => {
    const source = insertFeedSubscription(sqlite, { feedUrl: FEED_URL, groupName: 'News', siteUrl: 'https://example.com', title: 'Example' });
    const ids = ingestFeedItems(sqlite, { firstFetch: true, items: [post(1), post(2), post(3)], siteName: 'Example', sourceId: source.id });
    return { itemIds: ids, sourceId: source.id };
  });
  await sync();
  expect(existsSync(path.join(path.dirname(b.databasePath), FEED_SIDECAR_FILE_NAME))).toBe(true);
  const received = feedRows(b);
  expect(received.items).toEqual(feedRows(a).items);
  expect(received.items).toHaveLength(3);
  // The first post's category labels arrive intact; posts without any carry none.
  expect(received.items.map((row) => (row as { tags_json?: string | null }).tags_json ?? null).filter(Boolean)).toEqual(['["news","rust"]']);
  // B sees who fetches and what, never the address.
  expect(received.sources).toEqual([expect.objectContaining({ fetcher_device_name: 'desktop-a', group_name: 'News', id: sourceId, title: 'Example' })]);
  withLibrary(b, (sqlite) => {
    expect(getFeedSubscription(sqlite, sourceId)).toBeNull();
    expect(listFeedRemoteSources(sqlite)).toEqual([expect.objectContaining({ fetcherDeviceName: 'desktop-a', fetcherGone: false, id: sourceId })]);
    // Seen posts travel too, so a computer taking over never fetches them again.
    expect(sqlite.prepare('SELECT COUNT(*) FROM feed.feed_item_dedup WHERE source_id = ?').pluck().get(sourceId)).toBe(3);
  });
  return { first: itemIds[0]!, second: itemIds[1]!, sourceId, third: itemIds[2]! };
}

/** A fetches a post's full article: every computer gets the longer body under the same post. */
async function fetchFullText({ a, b, sync }: Computers, itemId: string) {
  const article = 'The whole article, paragraph after paragraph. '.repeat(40).trim();
  withLibrary(a, (sqlite) => {
    expect(replaceFeedItemWithFullText(sqlite, { content: article, itemId, now: '2026-11-30T00:00:00.000Z', wordCount: 240 })).toBe(true);
  });
  await sync();
  for (const snapshot of [a, b]) {
    withLibrary(snapshot, (sqlite) => {
      expect(getFeedItem(sqlite, itemId)).toMatchObject({ content: article, contentKind: 'full', wordCount: 240 });
    });
  }
}

/** Both computers work offline: a different post read on each, progress on one, and both save the same post. */
async function workOffline({ a, b, sync }: Computers, first: string, second: string) {
  withLibrary(a, (sqlite) => {
    setFeedItemsRead(sqlite, { itemIds: [first], now: '2026-12-01T00:00:01.000Z', value: true });
    saveFeedItemProgress(sqlite, { itemId: first, opened: true, scrollRatio: 0.5 }, '2026-12-01T00:00:02.000Z');
  });
  withLibrary(b, (sqlite) => {
    setFeedItemsRead(sqlite, { itemIds: [second], now: '2026-12-01T00:00:03.000Z', value: true });
  });
  for (const snapshot of [a, b]) {
    await withLibraryAsync(snapshot, async (sqlite) => {
      const item = getFeedItem(sqlite, second)!;
      const result = await saveFeedItemToLibrary(createBetterSqliteDbPort(sqlite), { hostName: snapshot.deviceId, item, now: '2026-12-01T00:00:04.000Z' });
      expect(result).toEqual({ nodeId: item.topicNodeId, status: 'created' });
    });
  }
  await sync();
  for (const snapshot of [a, b]) {
    // Progress written after the read change does not overwrite it, and neither computer's mark is lost.
    expect(feedRows(snapshot).states).toEqual(readStates(first, second));
    withLibrary(snapshot, (sqlite) => {
      expect(readFeedItemScrollRatio(sqlite, first)).toBeCloseTo(0.5, 4);
      const topicId = getFeedItem(sqlite, second)!.topicNodeId;
      expect(sqlite.prepare("SELECT COUNT(*) FROM nodes WHERE id = ? AND deleted_at IS NULL AND kind = 'topic'").pluck().get(topicId)).toBe(1);
    });
  }
  expect(feedRows(a)).toEqual(feedRows(b));
}

/** B takes over every subscription from A at once: every id stays, so posts, state and progress stay attached. */
async function handOver({ a, b, sync }: Computers, sourceId: string, first: string, second: string) {
  const secondSourceId = withLibrary(a, (sqlite) => {
    updateFeedSubscription(sqlite, sourceId, { autoFullText: true }, '2026-12-01T23:00:00.000Z');
    return insertFeedSubscription(sqlite, { feedUrl: SECOND_FEED_URL, groupName: 'Tech', siteUrl: 'https://second.example', title: 'Second' }).id;
  });
  await sync();
  withLibrary(b, (sqlite) => {
    expect(requestFeedHandoffAll(sqlite, {}, '2026-12-02T00:00:00.000Z')).toBe(2);
  });
  await sync();
  withLibrary(a, (sqlite) => processFeedHandoffs(sqlite, '2026-12-02T00:00:01.000Z'));
  await sync();
  withLibrary(b, (sqlite) => processFeedHandoffs(sqlite, '2026-12-02T00:00:02.000Z'));
  await sync();
  withLibrary(b, (sqlite) => {
    expect(getFeedSubscription(sqlite, sourceId))
      .toMatchObject({ autoFullText: true, feedUrl: FEED_URL, groupName: 'News', id: sourceId, title: 'Example' });
    expect(getFeedSubscription(sqlite, secondSourceId))
      .toMatchObject({ feedUrl: SECOND_FEED_URL, groupName: 'Tech', id: secondSourceId, title: 'Second' });
    expect(listFeedRemoteSources(sqlite)).toEqual([]);
    // New posts from the new fetcher arrive under the same subscription; one already seen is not fetched again.
    expect(ingestFeedItems(sqlite, { firstFetch: false, items: [post(3), post(4)], siteName: 'Example', sourceId })).toHaveLength(1);
  });
  withLibrary(a, (sqlite) => {
    expect(getFeedSubscription(sqlite, sourceId)).toBeNull();
    expect(getFeedSubscription(sqlite, secondSourceId)).toBeNull();
    expect(listFeedRemoteSources(sqlite)).toEqual([
      expect.objectContaining({ fetcherDeviceName: 'desktop-b', id: sourceId }),
      expect.objectContaining({ fetcherDeviceName: 'desktop-b', id: secondSourceId })
    ]);
  });
  await sync();
  const settled = feedRows(a);
  expect(settled).toEqual(feedRows(b));
  expect(settled.handoffs).toEqual([]);
  expect(settled.items).toHaveLength(4);
  expect(settled.items.every((item) => (item as { source_id: string }).source_id === sourceId)).toBe(true);
  expect(settled.states).toEqual(readStates(first, second));
  return secondSourceId;
}

it('syncs Feed between computers: posts, full text, merged state and progress, one Topic per post, and handing over fetching', async () => {
  const fixture = await createDesktopFramedSyncTwoProcessFixture(undefined, true, true);
  const computers: Computers = { a: fixture.leftSnapshot, b: fixture.rightSnapshot, sync: async () => {
    expect(await reconnectFixturePeer(fixture.left, fixture.rightSnapshot)).toMatchObject({ complete: true });
    expect(await reconnectFixturePeer(fixture.right, fixture.leftSnapshot)).toMatchObject({ complete: true });
  } };
  try {
    const { first, second, sourceId, third } = await subscribeAndFetch(computers);
    await fetchFullText(computers, third);
    await workOffline(computers, first, second);
    const secondSourceId = await handOver(computers, sourceId, first, second);
    expect(compareFramedSyncDatabaseInventories({ local: await readFixtureInventory(fixture.left),
      remote: await readFixtureInventory(fixture.right) })).toEqual([]);
    // The fetching computer leaves the group: nothing is cleaned up on the others, who are told to take over.
    withLibrary(computers.a, (sqlite) => {
      sqlite.prepare("UPDATE sync_group_devices SET state = 'left' WHERE device_name = 'desktop-b'").run();
      expect(listFeedRemoteSources(sqlite)).toEqual([
        expect.objectContaining({ fetcherGone: true, id: sourceId }),
        expect.objectContaining({ fetcherGone: true, id: secondSourceId })
      ]);
      expect(sqlite.prepare('SELECT COUNT(*) FROM feed.feed_items').pluck().get()).toBe(4);
    });
  } finally {
    await Promise.allSettled([fixture.left.close(), fixture.right.close()]);
    await fs.rm(fixture.root, { force: true, recursive: true });
  }
}, 120_000);
