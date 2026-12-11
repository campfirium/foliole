import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import type { DbPort } from '../sync/dbPort.js';

import { recordFeedSyncChange, recordFeedSyncChangePort } from './feedSyncLocalState.js';
import { FEED_SYNC_PAYLOAD_SQL, feedSyncContentHash } from './feedSyncPayloads.js';

/**
 * Sidecar v6: "ignore" is gone, so ignored posts become read ones. Every device
 * runs this on the same synced rows and must reach the same values, hence the
 * change time comes from the row and not from the clock. The `is_ignored`
 * columns stay unused.
 */
const IGNORED_UNREAD_SQL = 'SELECT item_id FROM feed.feed_item_state WHERE is_ignored = 1 AND is_read = 0';
const MARK_READ_SQL = `UPDATE feed.feed_item_state SET is_read = 1,
  read_changed_at = NULLIF(MAX(COALESCE(read_changed_at, ''), COALESCE(ignored_changed_at, '')), '')
  WHERE item_id = ?`;
const HAS_SYNC_STATE_SQL = "SELECT 1 AS present FROM main.sqlite_master WHERE type = 'table' AND name = 'sync_object_state'";
// The payload lost its ignore fields, so every stored hash of a state record is outdated.
const RECORDED_SQL = `SELECT s.object_id AS item_id FROM main.sync_object_state s
  JOIN feed.feed_item_state f ON f.item_id = s.object_id
  WHERE s.object_type = 'feed_item_state' AND s.deleted_at IS NULL`;
// Rewritten in place: a record already delivered stays delivered, since every device computes the same hash.
const REHASH_SQL = "UPDATE main.sync_object_state SET content_hash = ? WHERE object_type = 'feed_item_state' AND object_id = ?";

function payloadHash(payloadJson: string) {
  return feedSyncContentHash('feed_item_state', JSON.parse(payloadJson) as Record<string, unknown>);
}

export function retireFeedIgnore(sqlite: DatabaseMigrationTarget) {
  sqlite.transaction(() => {
    const ignored = sqlite.prepare(IGNORED_UNREAD_SQL).all() as { item_id: string }[];
    const hasSyncState = sqlite.prepare(HAS_SYNC_STATE_SQL).all().length > 0;
    const markRead = sqlite.prepare(MARK_READ_SQL);
    for (const { item_id } of ignored) {
      markRead.run(item_id);
      // A new local change, so a device still holding the old unread record hears about it.
      if (hasSyncState) recordFeedSyncChange(sqlite, 'feed_item_state', item_id);
    }
    if (!hasSyncState) return;
    const payload = sqlite.prepare(FEED_SYNC_PAYLOAD_SQL.feed_item_state);
    const rehash = sqlite.prepare(REHASH_SQL);
    for (const { item_id } of sqlite.prepare(RECORDED_SQL).all() as { item_id: string }[]) {
      const [row] = payload.all(item_id) as { payload_json: string }[];
      rehash.run(payloadHash(row!.payload_json), item_id);
    }
  })();
}

/** The same step for hosts that reach SQLite through a DbPort (the phones). */
export async function retireFeedIgnorePort(db: DbPort) {
  await db.transaction(async (tx) => {
    const ignored = await tx.query<{ item_id: string }>(IGNORED_UNREAD_SQL);
    const hasSyncState = (await tx.query(HAS_SYNC_STATE_SQL)).length > 0;
    for (const { item_id } of ignored) {
      await tx.run(MARK_READ_SQL, [item_id]);
      if (hasSyncState) await recordFeedSyncChangePort(tx, 'feed_item_state', item_id);
    }
    if (!hasSyncState) return;
    for (const { item_id } of await tx.query<{ item_id: string }>(RECORDED_SQL)) {
      const [row] = await tx.query<{ payload_json: string }>(FEED_SYNC_PAYLOAD_SQL.feed_item_state, [item_id]);
      await tx.run(REHASH_SQL, [payloadHash(row!.payload_json), item_id]);
    }
  });
}
