import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import type { NormalizedFeedItem } from './normalizeFeedItem.js';

/** A brand-new subscription keeps only the newest posts. */
export const FEED_FIRST_FETCH_LIMIT = 20;
/** Later fetches cap how many new posts one source may add at once. */
export const FEED_FETCH_ITEM_LIMIT = 50;

export interface FeedSubscription {
  id: string;
  feedUrl: string;
  siteUrl: string | null;
  title: string;
  allowPrivateNetwork: boolean;
  etag: string | null;
  lastModified: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  failureCount: number;
  nextFetchAt: string | null;
  createdAt: string;
}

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
}

export interface FeedItem extends FeedItemSummary {
  content: string;
  updatedAt: string;
}

interface SubscriptionRow {
  id: string;
  feed_url: string;
  site_url: string | null;
  title: string;
  allow_private_network: number;
  etag: string | null;
  last_modified: string | null;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  failure_count: number;
  next_fetch_at: string | null;
  created_at: string;
}

function toSubscription(row: SubscriptionRow): FeedSubscription {
  return {
    id: row.id,
    feedUrl: row.feed_url,
    siteUrl: row.site_url,
    title: row.title,
    allowPrivateNetwork: row.allow_private_network === 1,
    etag: row.etag,
    lastModified: row.last_modified,
    lastAttemptAt: row.last_attempt_at,
    lastSuccessAt: row.last_success_at,
    lastError: row.last_error,
    failureCount: row.failure_count,
    nextFetchAt: row.next_fetch_at,
    createdAt: row.created_at
  };
}

export function listFeedSubscriptions(sqlite: DatabaseMigrationTarget) {
  return (sqlite.prepare('SELECT * FROM main.feed_subscriptions ORDER BY created_at, id').all() as SubscriptionRow[])
    .map(toSubscription);
}

export function getFeedSubscription(sqlite: DatabaseMigrationTarget, id: string) {
  const row = sqlite.prepare('SELECT * FROM main.feed_subscriptions WHERE id = ?').all(id)[0] as SubscriptionRow | undefined;
  return row ? toSubscription(row) : null;
}

export function findFeedSubscriptionByUrl(sqlite: DatabaseMigrationTarget, feedUrl: string) {
  const row = sqlite.prepare('SELECT * FROM main.feed_subscriptions WHERE feed_url = ?').all(feedUrl)[0] as SubscriptionRow | undefined;
  return row ? toSubscription(row) : null;
}

export function insertFeedSubscription(sqlite: DatabaseMigrationTarget, input: {
  allowPrivateNetwork?: boolean;
  feedUrl: string;
  id?: string;
  now?: string;
  siteUrl: string | null;
  title: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const id = input.id ?? crypto.randomUUID();
  sqlite.prepare(`INSERT INTO main.feed_subscriptions
    (id, feed_url, site_url, title, allow_private_network, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, input.feedUrl, input.siteUrl, input.title, input.allowPrivateNetwork ? 1 : 0, now, now);
  return getFeedSubscription(sqlite, id)!;
}

export interface FeedFetchOutcome {
  at: string;
  error: string | null;
  etag?: string | null;
  lastModified?: string | null;
  nextFetchAt: string | null;
  siteUrl?: string | null;
  title?: string | null;
}

export function recordFeedFetchOutcome(sqlite: DatabaseMigrationTarget, id: string, outcome: FeedFetchOutcome) {
  if (outcome.error) {
    sqlite.prepare(`UPDATE main.feed_subscriptions SET last_attempt_at = ?, last_error = ?,
      failure_count = failure_count + 1, next_fetch_at = ?, updated_at = ? WHERE id = ?`)
      .run(outcome.at, outcome.error, outcome.nextFetchAt, outcome.at, id);
    return;
  }
  sqlite.prepare(`UPDATE main.feed_subscriptions SET last_attempt_at = ?, last_success_at = ?, last_error = NULL,
    failure_count = 0, next_fetch_at = ?,
    etag = CASE WHEN ? THEN ? ELSE etag END,
    last_modified = CASE WHEN ? THEN ? ELSE last_modified END,
    site_url = COALESCE(?, site_url),
    title = CASE WHEN title = '' AND ? IS NOT NULL THEN ? ELSE title END,
    updated_at = ? WHERE id = ?`)
    .run(
      outcome.at, outcome.at, outcome.nextFetchAt,
      outcome.etag === undefined ? 0 : 1, outcome.etag ?? null,
      outcome.lastModified === undefined ? 0 : 1, outcome.lastModified ?? null,
      outcome.siteUrl ?? null,
      outcome.title ?? null, outcome.title ?? null,
      outcome.at, id
    );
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
     content_kind, word_count, fetched_at, updated_at, sort_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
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
        item.publishedAt ?? now
      );
      inserted.push(id);
    }
    return inserted;
  })();
}

const SUMMARY_COLUMNS = `id, source_id, url, title, author, site_name, published_at, summary, image_url,
  content_kind, word_count, fetched_at`;

interface ItemRow {
  id: string;
  source_id: string;
  url: string | null;
  title: string;
  author: string | null;
  site_name: string | null;
  published_at: string | null;
  summary: string | null;
  image_url: string | null;
  content_kind: 'summary' | 'full';
  word_count: number;
  fetched_at: string;
  content?: string;
  updated_at?: string;
}

function toSummary(row: ItemRow): FeedItemSummary {
  return {
    id: row.id,
    sourceId: row.source_id,
    url: row.url,
    title: row.title,
    author: row.author,
    siteName: row.site_name,
    publishedAt: row.published_at,
    summary: row.summary,
    imageUrl: row.image_url,
    contentKind: row.content_kind,
    wordCount: row.word_count,
    fetchedAt: row.fetched_at
  };
}

export function listFeedItems(sqlite: DatabaseMigrationTarget, options: { limit?: number; sourceId?: string } = {}) {
  const limit = Math.max(1, Math.min(options.limit ?? 200, 500));
  const rows = options.sourceId
    ? sqlite.prepare(`SELECT ${SUMMARY_COLUMNS} FROM feed.feed_items WHERE source_id = ?
        ORDER BY sort_at DESC, id LIMIT ?`).all(options.sourceId, limit)
    : sqlite.prepare(`SELECT ${SUMMARY_COLUMNS} FROM feed.feed_items ORDER BY sort_at DESC, id LIMIT ?`).all(limit);
  return (rows as ItemRow[]).map(toSummary);
}

export function getFeedItem(sqlite: DatabaseMigrationTarget, id: string): FeedItem | null {
  const row = sqlite.prepare(`SELECT ${SUMMARY_COLUMNS}, content, updated_at FROM feed.feed_items WHERE id = ?`)
    .all(id)[0] as ItemRow | undefined;
  return row ? { ...toSummary(row), content: row.content ?? '', updatedAt: row.updated_at ?? row.fetched_at } : null;
}

export function countFeedItems(sqlite: DatabaseMigrationTarget, sourceId: string) {
  const row = sqlite.prepare('SELECT COUNT(*) AS count FROM feed.feed_items WHERE source_id = ?').all(sourceId)[0] as { count: number };
  return row.count;
}
