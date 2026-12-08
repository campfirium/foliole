import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

/** Fetcher-local subscription configuration (main library, never synced). */
export interface FeedSubscription {
  id: string;
  feedUrl: string;
  siteUrl: string | null;
  title: string;
  /** OPML folder the subscription is filed under; null when ungrouped. */
  groupName: string | null;
  /** null follows the Feed default; 0 never refreshes automatically; otherwise minutes. */
  refreshIntervalMinutes: number | null;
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

interface SubscriptionRow {
  id: string;
  feed_url: string;
  site_url: string | null;
  title: string;
  group_name: string | null;
  refresh_interval_minutes: number | null;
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
    groupName: row.group_name,
    refreshIntervalMinutes: row.refresh_interval_minutes,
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

function cleanGroupName(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function insertFeedSubscription(sqlite: DatabaseMigrationTarget, input: {
  allowPrivateNetwork?: boolean;
  feedUrl: string;
  groupName?: string | null;
  id?: string;
  now?: string;
  siteUrl: string | null;
  title: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const id = input.id ?? crypto.randomUUID();
  sqlite.prepare(`INSERT INTO main.feed_subscriptions
    (id, feed_url, site_url, title, group_name, allow_private_network, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, input.feedUrl, input.siteUrl, input.title, cleanGroupName(input.groupName), input.allowPrivateNetwork ? 1 : 0, now, now);
  return getFeedSubscription(sqlite, id)!;
}

export interface FeedSubscriptionPatch {
  allowPrivateNetwork?: boolean;
  groupName?: string | null;
  refreshIntervalMinutes?: number | null;
  title?: string;
}

/** Changes what the user manages on a subscription; fetch bookkeeping is left alone. */
export function updateFeedSubscription(sqlite: DatabaseMigrationTarget, id: string, patch: FeedSubscriptionPatch, now = new Date().toISOString()) {
  const current = getFeedSubscription(sqlite, id);
  if (!current) throw new Error('Subscription not found.');
  const title = patch.title === undefined ? current.title : patch.title.trim() || current.title;
  const groupName = patch.groupName === undefined ? current.groupName : cleanGroupName(patch.groupName);
  const interval = patch.refreshIntervalMinutes === undefined ? current.refreshIntervalMinutes : patch.refreshIntervalMinutes;
  if (interval !== null && (!Number.isInteger(interval) || interval < 0)) throw new Error('Refresh interval must be whole minutes.');
  const allow = patch.allowPrivateNetwork ?? current.allowPrivateNetwork;
  sqlite.prepare(`UPDATE main.feed_subscriptions SET title = ?, group_name = ?, refresh_interval_minutes = ?,
    allow_private_network = ?, updated_at = ? WHERE id = ?`)
    .run(title, groupName, interval, allow ? 1 : 0, now, id);
  return getFeedSubscription(sqlite, id)!;
}

/**
 * Unsubscribes: the configuration and the subscription's posts go. Topics
 * already saved from those posts stay in the library. Requires the feed
 * sidecar to be attached.
 */
export function removeFeedSubscription(sqlite: DatabaseMigrationTarget, id: string) {
  sqlite.transaction(() => {
    sqlite.prepare('DELETE FROM feed.feed_item_state WHERE item_id IN (SELECT id FROM feed.feed_items WHERE source_id = ?)').run(id);
    sqlite.prepare('DELETE FROM feed.feed_items WHERE source_id = ?').run(id);
    sqlite.prepare('DELETE FROM feed.feed_item_dedup WHERE source_id = ?').run(id);
    sqlite.prepare('DELETE FROM main.feed_subscriptions WHERE id = ?').run(id);
  })();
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
