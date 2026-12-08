import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { SYNC_SCHEMA_STATEMENTS } from '../../lib/core/database/syncSchemaStatements.js';
import { migrateFeedGapEvents } from '../../lib/core/feed/feedGaps.js';
import { migrateFeedSubscriptions } from '../../lib/core/feed/feedSubscriptionSchema.js';

/**
 * The parts of the library database Feed touches: subscriptions, the sync state
 * Feed changes are recorded in, and `nodes` (only its id and trash column are read).
 */
export function createFeedTestMainDatabase(sqlite: DatabaseMigrationTarget & { exec(sql: string): unknown }) {
  migrateFeedSubscriptions(sqlite);
  migrateFeedGapEvents(sqlite);
  for (const statement of SYNC_SCHEMA_STATEMENTS) sqlite.exec(statement);
  sqlite.exec('CREATE TABLE IF NOT EXISTS nodes (id TEXT PRIMARY KEY, deleted_at TEXT)');
}
