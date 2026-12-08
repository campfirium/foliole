import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { processFeedHandoffs } from './feedHandoff.js';
import { projectAllFeedSources } from './feedSubscriptions.js';
import { recordFeedSyncChange } from './feedSyncLocalState.js';
import { FEED_SYNC_OBJECT_TYPES, FEED_SYNC_ROW_SOURCES } from './feedSyncPayloads.js';

/**
 * Feed rows live in their own database file, so a restored library backup, a
 * lost sidecar or a crash between the two files can leave sync records that
 * no longer match the rows. Records without a row are dropped so other devices
 * send theirs again; rows without a record are recorded as local changes
 * (this also covers Feed data written before Feed synced).
 */
export function reconcileFeedSyncState(sqlite: DatabaseMigrationTarget, now = new Date().toISOString()) {
  const hasState = sqlite.prepare(
    "SELECT 1 FROM main.sqlite_master WHERE type = 'table' AND name = 'sync_object_state'").all().length > 0;
  if (!hasState) return { dropped: 0, recorded: 0 };
  let dropped = 0;
  let recorded = 0;
  sqlite.transaction(() => {
    for (const type of FEED_SYNC_OBJECT_TYPES) {
      const { key, table } = FEED_SYNC_ROW_SOURCES[type];
      const result = sqlite.prepare(`DELETE FROM main.sync_object_state WHERE object_type = ? AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM ${table} r WHERE r.${key} = sync_object_state.object_id)`).run(type) as { changes?: number };
      dropped += result.changes ?? 0;
      const missing = sqlite.prepare(`SELECT r.${key} AS id FROM ${table} r WHERE NOT EXISTS (
        SELECT 1 FROM main.sync_object_state s WHERE s.object_type = ? AND s.object_id = r.${key})`).all(type) as { id: string }[];
      for (const { id } of missing) if (recordFeedSyncChange(sqlite, type, id, now)) recorded += 1;
    }
  })();
  // Group membership decides which computer other devices see as the fetcher.
  projectAllFeedSources(sqlite, now);
  processFeedHandoffs(sqlite, now);
  return { dropped, recorded };
}
