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
  isIgnored: boolean;
  /** Derived from the library: whether the Topic this post becomes exists, and whether it is in the trash. */
  libraryState: FeedLibraryState;
}

export type FeedLibraryState = 'none' | 'saved' | 'trash';
export type FeedItemFilter = 'unread' | 'all' | 'saved' | 'ignored';

export interface FeedItem extends FeedItemSummary {
  content: string;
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

/**
 * Stores new posts for one subscription. Requires the feed sidecar to be
 * attached. Returns the ids of the inserted items, newest first.
 */
export function ingestFeedItems(sqlite: DatabaseMigrationTarget, input: {
  firstFetch: boolean;
  items: NormalizedFeedItem[];
  now?: string;
  siteName: string | null;
  sourceId: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const limit = input.firstFetch ? FEED_FIRST_FETCH_LIMIT : FEED_FETCH_ITEM_LIMIT;
  const seen = sqlite.prepare('SELECT 1 FROM feed.feed_item_dedup WHERE source_id = ? AND dedup_key = ?');
  const remember = sqlite.prepare('INSERT INTO feed.feed_item_dedup (source_id, dedup_key, item_id) VALUES (?, ?, ?)');
  const insert = sqlite.prepare(`INSERT INTO feed.feed_items
    (id, source_id, url, title, author, site_name, published_at, summary, image_url, content,
     content_kind, word_count, fetched_at, updated_at, sort_at, topic_node_id, body_hash, dedup_key)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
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
        item.publishedAt ?? now, feedTopicNodeIdFor(id), feedBodyHash(item.content), item.dedupKey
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
      body_hash = ?, updated_at = ?, image_url = COALESCE(image_url, ?) WHERE id = ?`)
      .run(input.content, input.wordCount, feedBodyHash(input.content), now, firstMarkdownImage(input.content), input.itemId) as { changes?: number };
    if (!changed.changes) return false;
    recordFeedSyncChange(sqlite, 'feed_item', input.itemId, now);
    return true;
  })();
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
  insertFeedSubscription,
  listFeedSubscriptions,
  recordFeedFetchOutcome,
  removeFeedSubscription,
  updateFeedSubscription
} from './feedSubscriptions.js';

export {
  countFeedItems,
  countUnreadFeedItems,
  type FeedItemListQuery,
  type FeedSearchCandidate,
  getFeedItem,
  listFeedItems,
  markFeedItemsRead,
  searchFeedItemCandidates,
  setFeedItemState
} from './feedItemQueries.js';
