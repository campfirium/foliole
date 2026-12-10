import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import { addColumnIfMissing } from '../database/numberedMigrationHelpers.js';

import { isFeedUrlLocalOnlyByDefault } from './cloudFetchingRules.js';
import { FEED_FETCH_SETTINGS_KEY, normalizeFeedFetchSettings } from './feedSchedule.js';

/**
 * Fetcher-local subscription configuration. Lives in the main library so local
 * backups keep the subscription list; it is never synced because it holds
 * feed addresses (which may carry tokens).
 */
export const FEED_SUBSCRIPTION_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS feed_subscriptions (
    id TEXT PRIMARY KEY,
    feed_url TEXT NOT NULL,
    site_url TEXT,
    title TEXT NOT NULL,
    -- Retired: the local-network switch is global now (feed_fetch_settings); read once by migrateFeedAllowPrivateNetworkSetting.
    allow_private_network INTEGER NOT NULL DEFAULT 0,
    group_name TEXT,
    refresh_interval_minutes INTEGER,
    etag TEXT,
    last_modified TEXT,
    last_attempt_at TEXT,
    last_success_at TEXT,
    last_error TEXT,
    failure_count INTEGER NOT NULL DEFAULT 0,
    next_fetch_at TEXT,
    auto_full_text INTEGER NOT NULL DEFAULT 0,
    full_text_blocked_count INTEGER NOT NULL DEFAULT 0,
    local_only INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_feed_subscriptions_url ON feed_subscriptions (feed_url)'
];

export function migrateFeedSubscriptions(sqlite: DatabaseMigrationTarget) {
  for (const statement of FEED_SUBSCRIPTION_SCHEMA) sqlite.exec(statement);
}

/** Adds the OPML folder and per-source refresh interval to libraries created before them. */
export function migrateFeedSubscriptionManagement(sqlite: DatabaseMigrationTarget) {
  addColumnIfMissing(sqlite, 'feed_subscriptions', 'group_name', 'TEXT');
  addColumnIfMissing(sqlite, 'feed_subscriptions', 'refresh_interval_minutes', 'INTEGER');
}

/** Adds the per-source automatic full-text switch and its block counter. */
export function migrateFeedSubscriptionFullText(sqlite: DatabaseMigrationTarget) {
  addColumnIfMissing(sqlite, 'feed_subscriptions', 'auto_full_text', 'INTEGER NOT NULL DEFAULT 0');
  addColumnIfMissing(sqlite, 'feed_subscriptions', 'full_text_blocked_count', 'INTEGER NOT NULL DEFAULT 0');
}

/**
 * Adds the per-source "fetch on this computer only" switch that keeps a
 * subscription away from the cloud buffer. Existing subscriptions whose address
 * looks like it carries a credential, or that reach the local network, start on.
 */
export function migrateFeedSubscriptionLocalOnly(sqlite: DatabaseMigrationTarget) {
  addColumnIfMissing(sqlite, 'feed_subscriptions', 'local_only', 'INTEGER NOT NULL DEFAULT 0');
  const rows = sqlite.prepare('SELECT id, feed_url, allow_private_network FROM feed_subscriptions').all() as
    { allow_private_network: number; feed_url: string; id: string }[];
  const mark = sqlite.prepare('UPDATE feed_subscriptions SET local_only = 1 WHERE id = ?');
  for (const row of rows) {
    if (row.allow_private_network === 1 || isFeedUrlLocalOnlyByDefault(row.feed_url)) mark.run(row.id);
  }
}

/**
 * The local-network switch moved from each subscription to Feed settings: when
 * any subscription had it on, the global switch starts on.
 */
export function migrateFeedAllowPrivateNetworkSetting(sqlite: DatabaseMigrationTarget) {
  const allowed = sqlite.prepare('SELECT 1 FROM feed_subscriptions WHERE allow_private_network = 1 LIMIT 1').all().length > 0;
  if (!allowed) return;
  const row = sqlite.prepare('SELECT value FROM settings WHERE key = ?').all(FEED_FETCH_SETTINGS_KEY)[0] as { value: string } | undefined;
  let current: unknown;
  try {
    current = row ? JSON.parse(row.value) : null;
  } catch {
    current = null;
  }
  const next = { ...normalizeFeedFetchSettings(current), allowPrivateNetwork: true };
  sqlite.prepare(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .run(FEED_FETCH_SETTINGS_KEY, JSON.stringify(next), new Date().toISOString());
}
