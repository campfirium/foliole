import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { recordFeedSyncChange } from './feedSyncLocalState.js';
import { feedBodyHash } from './feedSyncPayloads.js';
import { feedTopicNodeIdFor } from './feedTopicId.js';
import type { NormalizedFeedItem } from './normalizeFeedItem.js';

/** A brand-new subscription keeps only the newest posts. */
export const FEED_FIRST_FETCH_LIMIT = 20;
/** Later fetches cap how many new posts one source may add at once. */
export const FEED_FETCH_ITEM_LIMIT = 50;

export interface FeedItemSummary {
  id: string;
  sourceId: string;
  url: string | null;
  title: string;
  author: string | null;
  siteName: string | null;
  publishedAt: string | null;
  summary: string | null;
  imageUrl: string | null;
  contentKind: 'summary' | 'full';
  wordCount: number;
  fetchedAt: string;
  topicNodeId: string;
  isRead: boolean;
  /** Derived from the library: whether the Topic this post becomes exists, and whether it is in the trash. */
  libraryState: FeedLibraryState;
}

export type FeedLibraryState = 'none' | 'saved' | 'trash';
export type FeedItemFilter = 'unread' | 'all' | 'saved';

export interface FeedItem extends FeedItemSummary {
  content: string;
  /** Home page of the subscription, when the subscription still exists. */
  siteUrl?: string | null;
  /** The feed's own category labels; empty for posts stored before they were kept. */
  tags?: string[];
  updatedAt: string;
}

function newestFirst(items: NormalizedFeedItem[]) {
  // Feeds are usually newest-first already; undated items keep feed order.
  return items
    .map((item, index) => ({ item, index }))
    .sort((left, right) => {
      const leftAt = left.item.publishedAt ?? '';
      const rightAt = right.item.publishedAt ?? '';
      if (leftAt && rightAt && leftAt !== rightAt) return leftAt < rightAt ? 1 : -1;
      return left.index - right.index;
    })
    .map(({ item }) => item);
}

/** Whether this subscription ever stored or set aside a post. Requires the feed sidecar. */
export function hasSeenFeedItems(sqlite: DatabaseMigrationTarget, sourceId: string) {
  return sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? LIMIT 1').all(sourceId).length > 0;
}

/**
 * Stores new posts for one subscription. Requires the feed sidecar to be
 * attached. Returns the ids of the inserted items, newest first.
 */
export function ingestFeedItems(sqlite: DatabaseMigrationTarget, input: {
  firstFetch: boolean;
  items: NormalizedFeedItem[];
  /** Overrides how many new posts one call keeps; the cloud buffer's backlog keeps them all. */
  limit?: number;
  now?: string;
  siteName: string | null;
  sourceId: string;
}) {
  const now = input.now ?? new Date().toISOString();
  // Posts without a date keep the order their feed or page lists them in.
  const undatedSortAt = (index: number) => new Date(Date.parse(now) - index).toISOString();
  const limit = input.limit ?? (input.firstFetch ? FEED_FIRST_FETCH_LIMIT : FEED_FETCH_ITEM_LIMIT);
  const seen = sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? AND dedup_key = ?');
  const remember = sqlite.prepare('INSERT INTO feed.feed_item_dedup (source_id, dedup_key, item_id) VALUES (?, ?, ?)');
  const insert = sqlite.prepare(`INSERT INTO feed.feed_items
    (id, source_id, url, title, author, site_name, published_at, summary, image_url, content,
     content_kind, word_count, fetched_at, updated_at, sort_at, topic_node_id, body_hash, dedup_key, tags_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  return sqlite.transaction(() => {
    const inserted: string[] = [];
    const batchKeys = new Set<string>();
    for (const item of newestFirst(input.items)) {
      if (batchKeys.has(item.dedupKey)) continue;
      batchKeys.add(item.dedupKey);
      if (seen.all(input.sourceId, item.dedupKey).length > 0) continue;
      if (inserted.length >= limit) {
        // Overflow posts are remembered as seen so they do not arrive later.
        remember.run(input.sourceId, item.dedupKey, '');
        continue;
      }
      const id = crypto.randomUUID();
      remember.run(input.sourceId, item.dedupKey, id);
      insert.run(
        id, input.sourceId, item.url, item.title, item.author, input.siteName, item.publishedAt, item.summary,
        item.imageUrl, item.content, item.contentKind, item.wordCount, now, item.updatedAt ?? now,
        item.publishedAt ?? undatedSortAt(inserted.length), feedTopicNodeIdFor(id), feedBodyHash(item.content), item.dedupKey,
        item.categories?.length ? JSON.stringify(item.categories) : null
      );
      recordFeedSyncChange(sqlite, 'feed_item', id, now);
      inserted.push(id);
    }
    return inserted;
  })();
}

/**
 * Replaces a post's body with the full article fetched from its page. Only the
 * fetching computer writes posts; other devices receive the longer body by sync.
 * Requires the feed sidecar to be attached. Returns false when the post is gone.
 */
export function replaceFeedItemWithFullText(sqlite: DatabaseMigrationTarget, input: {
  content: string;
  itemId: string;
  now?: string;
  wordCount: number;
}) {
  const now = input.now ?? new Date().toISOString();
  return sqlite.transaction(() => {
    const changed = sqlite.prepare(`UPDATE feed.feed_items SET content = ?, content_kind = 'full', word_count = ?,
      body_hash = ?, updated_at = ?, image_url = COALESCE(image_url, ?), compacted_at = NULL WHERE id = ?`)
      .run(input.content, input.wordCount, feedBodyHash(input.content), now, firstMarkdownImage(input.content), input.itemId) as { changes?: number };
    if (!changed.changes) return false;
    recordFeedSyncChange(sqlite, 'feed_item', input.itemId, now);
    return true;
  })();
}

/** New subscriptions and backlogs fetch the full article of this many newest posts on their own. */
export const FEED_AUTO_FULL_TEXT_LIMIT = 10;

/**
 * The newest summary-only posts with a web page among `itemIds` (or, without
 * them, among all the subscription's posts), at most ten: the ones automatic
 * full text fetches. Older ones wait until they are opened.
 */
export function listFeedAutoFullTextCandidates(sqlite: DatabaseMigrationTarget, sourceId: string, itemIds?: string[]) {
  const summaryOnly = `SELECT id FROM feed.feed_items WHERE source_id = ? AND content_kind = 'summary' AND url IS NOT NULL AND compacted_at IS NULL`;
  if (!itemIds) {
    return (sqlite.prepare(`${summaryOnly} ORDER BY sort_at DESC, id LIMIT ?`).all(sourceId, FEED_AUTO_FULL_TEXT_LIMIT) as
      { id: string }[]).map((row) => row.id);
  }
  // Keeps the order given: posts just fetched arrive newest first, which undated feeds only show by their order.
  const check = sqlite.prepare(`${summaryOnly} AND id = ?`);
  const picked: string[] = [];
  for (const id of itemIds) {
    if (picked.length >= FEED_AUTO_FULL_TEXT_LIMIT) break;
    if (check.all(sourceId, id).length > 0) picked.push(id);
  }
  return picked;
}

function firstMarkdownImage(markdown: string) {
  return /!\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/.exec(markdown)?.[1] ?? null;
}

export {
  findFeedSubscriptionByUrl,
  type FeedFetchOutcome,
  type FeedSubscription,
  type FeedSubscriptionPatch,
  getFeedSubscription,
  FEED_FULL_TEXT_PAUSE_AFTER_BLOCKS,
  insertFeedSubscription,
  listFeedSubscriptions,
  moveFeedSubscription,
  readFeedAllowPrivateNetwork,
  recordFeedFetchOutcome,
  recordFeedFullTextAnswer,
  removeFeedSubscription,
  updateFeedSubscription
} from './feedSubscriptions.js';

export {
  countFeedItems,
  countFeedItemsBySource,
  countUnreadFeedItems,
  type FeedItemListQuery,
  type FeedSearchCandidate,
  type FeedSourceItemStats,
  findFeedItemIdByTopicNodeId,
  getFeedItem,
  listFeedItems,
  markFeedItemsRead,
  searchFeedItemCandidates,
  setFeedItemsRead
} from './feedItemQueries.js';
export { rememberFeedAddress } from './feedAddressAliases.js';
export { findKnownFeedSubscription } from './feedKnownSubscription.js';
