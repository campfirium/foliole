import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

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
    allow_private_network INTEGER NOT NULL DEFAULT 0,
    etag TEXT,
    last_modified TEXT,
    last_attempt_at TEXT,
    last_success_at TEXT,
    last_error TEXT,
    failure_count INTEGER NOT NULL DEFAULT 0,
    next_fetch_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_feed_subscriptions_url ON feed_subscriptions (feed_url)'
];

export function migrateFeedSubscriptions(sqlite: DatabaseMigrationTarget) {
  for (const statement of FEED_SUBSCRIPTION_SCHEMA) sqlite.exec(statement);
}
