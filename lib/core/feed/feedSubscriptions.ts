import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { isFeedUrlLocalOnlyByDefault, isPrivateNetworkFeedUrl } from './cloudFetchingRules.js';
import { feedAddressVariants, forgetFeedAddresses, rememberFeedAddress } from './feedAddressAliases.js';
import { type FeedGapNotice, listOpenFeedGaps, removeFeedGaps } from './feedGaps.js';
import { listFeedIcons } from './feedIcon.js';
import { FEED_FETCH_SETTINGS_KEY, normalizeFeedFetchSettings } from './feedSchedule.js';
import { recordFeedSyncChange, recordFeedSyncChanges } from './feedSyncLocalState.js';
import { feedUrlFingerprint } from './feedSyncPayloads.js';

/** Refused or verification-page answers in a row after which automatic full text pauses. */
export const FEED_FULL_TEXT_PAUSE_AFTER_BLOCKS = 2;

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
  /**
   * May reach this computer or the local network: the global switch is on and the
   * feed's own address is private. Derived on read, not stored per subscription.
   */
  allowPrivateNetwork: boolean;
  /** Fetch the full article of new summary-only posts automatically. */
  autoFullText: boolean;
  /** Automatic full text stopped after the site kept refusing or showing a verification page. */
  autoFullTextPaused: boolean;
  /** Fetched on this computer only: never sent to the cloud buffer. */
  localOnly: boolean;
  etag: string | null;
  lastModified: string | null;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  failureCount: number;
  nextFetchAt: string | null;
  createdAt: string;
  /** The newest gap between fetches not yet filled or dismissed; only the subscription list carries it. */
  gap?: FeedGapNotice | null;
  /** The site's small icon as a data: URI, once its fetcher found one. */
  iconData?: string | null;
}

interface SubscriptionRow {
  id: string;
  feed_url: string;
  site_url: string | null;
  title: string;
  group_name: string | null;
  refresh_interval_minutes: number | null;
  auto_full_text: number;
  full_text_blocked_count: number;
  local_only: number;
  etag: string | null;
  last_modified: string | null;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  failure_count: number;
  next_fetch_at: string | null;
  created_at: string;
}

/** The global local-network switch (Settings → Feed); off when it was never set. */
export function readFeedAllowPrivateNetwork(sqlite: DatabaseMigrationTarget) {
  const row = sqlite.prepare('SELECT value FROM main.settings WHERE key = ?').all(FEED_FETCH_SETTINGS_KEY)[0] as { value: string } | undefined;
  if (!row) return false;
  try {
    return normalizeFeedFetchSettings(JSON.parse(row.value)).allowPrivateNetwork;
  } catch {
    return false;
  }
}

function toSubscription(row: SubscriptionRow, allowPrivateNetwork: boolean): FeedSubscription {
  return {
    id: row.id,
    feedUrl: row.feed_url,
    siteUrl: row.site_url,
    title: row.title,
    groupName: row.group_name,
    refreshIntervalMinutes: row.refresh_interval_minutes,
    // Only a feed whose own address is private is let through, and only with the global switch on.
    allowPrivateNetwork: allowPrivateNetwork && isPrivateNetworkFeedUrl(row.feed_url),
    autoFullText: row.auto_full_text === 1,
    autoFullTextPaused: row.auto_full_text === 1 && row.full_text_blocked_count >= FEED_FULL_TEXT_PAUSE_AFTER_BLOCKS,
    localOnly: row.local_only === 1,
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
  const gaps = listOpenFeedGaps(sqlite);
  const allow = readFeedAllowPrivateNetwork(sqlite);
  const icons = listFeedIcons(sqlite);
  return (sqlite.prepare('SELECT * FROM main.feed_subscriptions ORDER BY created_at, id').all() as SubscriptionRow[])
    .map((row) => ({ ...toSubscription(row, allow), gap: gaps.get(row.id) ?? null, iconData: icons.get(row.id) ?? null }));
}

export function getFeedSubscription(sqlite: DatabaseMigrationTarget, id: string) {
  const row = sqlite.prepare('SELECT * FROM main.feed_subscriptions WHERE id = ?').all(id)[0] as SubscriptionRow | undefined;
  return row ? toSubscription(row, readFeedAllowPrivateNetwork(sqlite)) : null;
}

/** The subscription at this address, however it is spelled; the exact spelling wins. */
export function findFeedSubscriptionByUrl(sqlite: DatabaseMigrationTarget, feedUrl: string) {
  const variants = feedAddressVariants(feedUrl);
  const rows = sqlite.prepare(`SELECT * FROM main.feed_subscriptions WHERE feed_url IN (${variants.map(() => '?').join(', ')})`)
    .all(...variants) as SubscriptionRow[];
  const row = rows.find((item) => item.feed_url === feedUrl) ?? rows[0];
  return row ? toSubscription(row, readFeedAllowPrivateNetwork(sqlite)) : null;
}

function cleanGroupName(value: string | null | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

/**
 * A subscription another computer fetched (seen here as its projection) is taken
 * over under the same id when this computer subscribes to the same address, e.g.
 * by importing the OPML the other computer exported. Posts and state stay with it.
 */
function findClaimableFeedSource(sqlite: DatabaseMigrationTarget, feedUrl: string) {
  const attached = (sqlite.prepare('PRAGMA database_list').all() as { name?: unknown }[]).some((row) => row.name === 'feed');
  if (!attached) return null;
  const row = sqlite.prepare(`SELECT s.id FROM feed.feed_sources s WHERE s.url_fingerprint = ?
    AND NOT EXISTS (SELECT 1 FROM main.feed_subscriptions l WHERE l.id = s.id) ORDER BY s.id LIMIT 1`)
    .all(feedUrlFingerprint(feedUrl))[0] as { id: string } | undefined;
  return row?.id ?? null;
}

export function insertFeedSubscription(sqlite: DatabaseMigrationTarget, input: {
  feedUrl: string;
  groupName?: string | null;
  id?: string;
  localOnly?: boolean;
  now?: string;
  siteUrl: string | null;
  title: string;
}) {
  const now = input.now ?? new Date().toISOString();
  const id = input.id ?? findClaimableFeedSource(sqlite, input.feedUrl) ?? crypto.randomUUID();
  const localOnly = input.localOnly ?? isFeedUrlLocalOnlyByDefault(input.feedUrl);
  sqlite.prepare(`INSERT INTO main.feed_subscriptions
    (id, feed_url, site_url, title, group_name, local_only, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(id, input.feedUrl, input.siteUrl, input.title, cleanGroupName(input.groupName), localOnly ? 1 : 0, now, now);
  projectFeedSource(sqlite, id, now);
  return getFeedSubscription(sqlite, id)!;
}

/**
 * Follows a feed to its new address, unless another subscription is already
 * there. An address carrying a key stays off the cloud buffer.
 */
export function moveFeedSubscription(sqlite: DatabaseMigrationTarget, id: string, feedUrl: string, now = new Date().toISOString()) {
  const taken = findFeedSubscriptionByUrl(sqlite, feedUrl);
  if (taken && taken.id !== id) return false;
  rememberFeedAddress(sqlite, id, getFeedSubscription(sqlite, id)!.feedUrl);
  sqlite.prepare(`UPDATE main.feed_subscriptions SET feed_url = ?, etag = NULL, last_modified = NULL,
    local_only = CASE WHEN ? THEN 1 ELSE local_only END, updated_at = ? WHERE id = ?`)
    .run(feedUrl, isFeedUrlLocalOnlyByDefault(feedUrl) ? 1 : 0, now, id);
  projectFeedSource(sqlite, id, now);
  return true;
}

export interface FeedSubscriptionPatch {
  /** Turning it on, or on again, also lifts a pause. */
  autoFullText?: boolean;
  groupName?: string | null;
  localOnly?: boolean;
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
  const autoFullText = patch.autoFullText ?? current.autoFullText;
  const localOnly = patch.localOnly ?? current.localOnly;
  sqlite.prepare(`UPDATE main.feed_subscriptions SET title = ?, group_name = ?, refresh_interval_minutes = ?,
    auto_full_text = ?, local_only = ?,
    full_text_blocked_count = CASE WHEN ? THEN 0 ELSE full_text_blocked_count END, updated_at = ? WHERE id = ?`)
    .run(title, groupName, interval, autoFullText ? 1 : 0, localOnly ? 1 : 0,
      patch.autoFullText === true ? 1 : 0, now, id);
  projectFeedSource(sqlite, id, now);
  return getFeedSubscription(sqlite, id)!;
}

/**
 * Unsubscribes: the configuration and the subscription's posts go. Topics
 * already saved from those posts stay in the library. Requires the feed
 * sidecar to be attached.
 */
export function removeFeedSubscription(sqlite: DatabaseMigrationTarget, id: string, now = new Date().toISOString()) {
  sqlite.transaction(() => {
    const itemIds = (sqlite.prepare('SELECT id FROM feed.feed_items WHERE source_id = ?').all(id) as { id: string }[]).map((row) => row.id);
    const items = 'SELECT id FROM feed.feed_items WHERE source_id = ?';
    sqlite.prepare(`DELETE FROM feed.feed_item_state WHERE item_id IN (${items})`).run(id);
    sqlite.prepare(`DELETE FROM feed.feed_item_progress WHERE item_id IN (${items})`).run(id);
    sqlite.prepare('DELETE FROM feed.feed_items WHERE source_id = ?').run(id);
    sqlite.prepare('DELETE FROM feed.feed_item_dedup WHERE source_id = ?').run(id);
    sqlite.prepare('DELETE FROM feed.feed_sources WHERE id = ?').run(id);
    sqlite.prepare('DELETE FROM main.feed_subscriptions WHERE id = ?').run(id);
    removeFeedGaps(sqlite, id);
    forgetFeedAddresses(sqlite, id);
    // Every device drops the subscription and its posts with it.
    for (const type of ['feed_item_state', 'feed_item_progress', 'feed_item'] as const) recordFeedSyncChanges(sqlite, type, itemIds, now);
    recordFeedSyncChange(sqlite, 'feed_source', id, now);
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
  projectFeedSource(sqlite, id, outcome.at);
}

export interface FeedFetcherIdentity {
  deviceKey: string | null;
  deviceName: string | null;
}

/** This computer as other devices know it: its sync group identity, or its standalone id before joining one. */
export function readFeedFetcherIdentity(sqlite: DatabaseMigrationTarget): FeedFetcherIdentity {
  const table = (name: string) => sqlite.prepare("SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = ?").all(name).length > 0;
  if (table('sync_group_local_state')) {
    const row = sqlite.prepare(`SELECT l.local_device_identity_key AS device_key, d.device_name AS device_name
      FROM main.sync_group_local_state l LEFT JOIN main.sync_group_devices d
        ON d.group_id = l.group_id AND d.device_identity_key = l.local_device_identity_key
      WHERE l.singleton_id = 1 AND l.state = 'active'`).all()[0] as { device_key: string; device_name: string | null } | undefined;
    if (row) return { deviceKey: row.device_key, deviceName: row.device_name };
  }
  if (table('settings')) {
    const row = sqlite.prepare("SELECT value FROM main.settings WHERE key = 'standalone_device_uuid'").all()[0] as { value: string } | undefined;
    if (row) {
      try { return { deviceKey: JSON.parse(row.value) as string, deviceName: null }; } catch { /* fall through */ }
    }
  }
  return { deviceKey: null, deviceName: null };
}

/**
 * Writes the display projection other devices see for one subscription: name,
 * site, group, an address fingerprint and which computer fetches it. Never the address.
 */
export function projectFeedSource(sqlite: DatabaseMigrationTarget, id: string, now = new Date().toISOString(),
  fetcher: FeedFetcherIdentity = readFeedFetcherIdentity(sqlite)) {
  const subscription = getFeedSubscription(sqlite, id);
  if (!subscription) return;
  sqlite.prepare(`INSERT INTO feed.feed_sources (id, title, site_url, group_name, url_fingerprint, fetcher_device_key, fetcher_device_name)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, site_url = excluded.site_url,
      group_name = excluded.group_name, url_fingerprint = excluded.url_fingerprint,
      fetcher_device_key = excluded.fetcher_device_key, fetcher_device_name = excluded.fetcher_device_name`)
    .run(id, subscription.title, subscription.siteUrl, subscription.groupName, feedUrlFingerprint(subscription.feedUrl),
      fetcher.deviceKey, fetcher.deviceName);
  recordFeedSyncChange(sqlite, 'feed_source', id, now);
}

/** Refreshes every projection, e.g. after this computer joined a sync group and got a new identity. */
export function projectAllFeedSources(sqlite: DatabaseMigrationTarget, now = new Date().toISOString()) {
  const fetcher = readFeedFetcherIdentity(sqlite);
  sqlite.transaction(() => {
    for (const subscription of listFeedSubscriptions(sqlite)) projectFeedSource(sqlite, subscription.id, now, fetcher);
  })();
}

/**
 * Counts a full-text answer from a subscription's site: refusals and verification
 * pages in a row pause automatic full text; an article before that resets the count.
 * Returns whether this answer paused it.
 */
export function recordFeedFullTextAnswer(sqlite: DatabaseMigrationTarget, id: string, blocked: boolean) {
  const before = getFeedSubscription(sqlite, id);
  if (!before) return false;
  // A pause holds until automatic full text is turned on again, even after a post fetched by hand succeeds.
  sqlite.prepare(`UPDATE main.feed_subscriptions SET full_text_blocked_count = CASE WHEN ? THEN full_text_blocked_count + 1
    WHEN full_text_blocked_count >= ? THEN full_text_blocked_count ELSE 0 END WHERE id = ?`)
    .run(blocked ? 1 : 0, FEED_FULL_TEXT_PAUSE_AFTER_BLOCKS, id);
  return !before.autoFullTextPaused && getFeedSubscription(sqlite, id)!.autoFullTextPaused;
}
