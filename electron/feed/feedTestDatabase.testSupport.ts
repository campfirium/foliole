import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { SYNC_SCHEMA_STATEMENTS } from '../../lib/core/database/syncSchemaStatements.js';
import { migrateFeedGapEvents } from '../../lib/core/feed/feedGaps.js';
import { migrateFeedSubscriptions } from '../../lib/core/feed/feedSubscriptionSchema.js';

/**
 * The parts of the library database Feed touches: subscriptions, the sync state
 * Feed changes are recorded in, `nodes` (only its id and trash column are read)
 * and `settings` (Feed's global switches).
 */
export function createFeedTestMainDatabase(sqlite: DatabaseMigrationTarget & { exec(sql: string): unknown }) {
  migrateFeedSubscriptions(sqlite);
  migrateFeedGapEvents(sqlite);
  for (const statement of SYNC_SCHEMA_STATEMENTS) sqlite.exec(statement);
  sqlite.exec('CREATE TABLE IF NOT EXISTS nodes (id TEXT PRIMARY KEY, deleted_at TEXT)');
  sqlite.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL)');
}

/** Turns the global "allow local network addresses" Feed switch on or off. */
export function setFeedTestAllowPrivateNetwork(sqlite: DatabaseMigrationTarget, allow: boolean) {
  sqlite.prepare(`INSERT INTO settings (key, value, updated_at) VALUES ('feed_fetch_settings', ?, '2026-12-01T00:00:00.000Z')
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(JSON.stringify({ allowPrivateNetwork: allow, intervalMinutes: 30, refreshOnLaunch: true }));
}
