import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';

import {
  FEED_SYNC_PAYLOAD_SQL,
  feedSyncContentHash,
  feedSyncTombstoneHash,
  type FeedSyncObjectType
} from './feedSyncPayloads.js';

/** Writer label for Feed changes made on this device (diagnostic only). */
export const FEED_LOCAL_WRITER = 'local-feed';

const UPSERT_STATE_SQL = `INSERT INTO main.sync_object_state
  (object_type, object_id, state_seq, current_version_id, content_hash, last_modified_by_host_name, updated_at, deleted_at, sync_dirty)
  VALUES (?, ?, ${NEXT_SYNC_STATE_SEQ_SQL}, NULL, ?, ?, ?, ?, 1)
  ON CONFLICT(object_type, object_id) DO UPDATE SET state_seq = excluded.state_seq, content_hash = excluded.content_hash,
    last_modified_by_host_name = excluded.last_modified_by_host_name, updated_at = excluded.updated_at,
    deleted_at = excluded.deleted_at, sync_dirty = 1`;

interface CurrentState { content_hash: string; deleted_at: string | null; updated_at: string }

function readState(sqlite: DatabaseMigrationTarget, type: FeedSyncObjectType, id: string) {
  return sqlite.prepare('SELECT content_hash, deleted_at, updated_at FROM main.sync_object_state WHERE object_type = ? AND object_id = ?')
    .all(type, id)[0] as CurrentState | undefined;
}

/** A change time strictly after the last one, so last-writer-wins never ties with our own previous write. */
function nextTimestamp(now: string, previous: string | undefined) {
  const previousTime = Date.parse(previous ?? '');
  return previousTime >= Date.parse(now) ? new Date(previousTime + 1).toISOString() : now;
}

/**
 * Records that a Feed object changed on this device, from its current row. A
 * missing row records a deletion. Must run in the same transaction as the row write.
 */
export function recordFeedSyncChange(sqlite: DatabaseMigrationTarget, type: FeedSyncObjectType, id: string, now = new Date().toISOString()) {
  const row = sqlite.prepare(FEED_SYNC_PAYLOAD_SQL[type]).all(id)[0] as { payload_json: string } | undefined;
  const current = readState(sqlite, type, id);
  if (!row) {
    if (!current || current.deleted_at) return false;
    const at = nextTimestamp(now, current.updated_at);
    sqlite.prepare(UPSERT_STATE_SQL).run(type, id, feedSyncTombstoneHash(type, id), FEED_LOCAL_WRITER, at, at);
    return true;
  }
  const hash = feedSyncContentHash(type, JSON.parse(row.payload_json) as Record<string, unknown>);
  if (current?.content_hash === hash && !current.deleted_at) return false;
  sqlite.prepare(UPSERT_STATE_SQL).run(type, id, hash, FEED_LOCAL_WRITER, nextTimestamp(now, current?.updated_at), null);
  return true;
}

export function recordFeedSyncChanges(sqlite: DatabaseMigrationTarget, type: FeedSyncObjectType, ids: Iterable<string>, now?: string) {
  for (const id of ids) recordFeedSyncChange(sqlite, type, id, now);
}
