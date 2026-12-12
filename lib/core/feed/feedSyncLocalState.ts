import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';
import { NEXT_SYNC_STATE_SEQ_SQL, SYNC_STATE_SEQ_BASE_SQL } from '../database/syncStateSequenceSchemaStatements.js';
import type { DbPort } from '../sync/dbPort.js';

import {
  FEED_ITEM_STATE_PAYLOAD_SELECT,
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

const READ_STATE_SQL = 'SELECT content_hash, deleted_at, updated_at FROM main.sync_object_state WHERE object_type = ? AND object_id = ?';

function readState(sqlite: DatabaseMigrationTarget, type: FeedSyncObjectType, id: string) {
  return sqlite.prepare(READ_STATE_SQL).all(type, id)[0] as CurrentState | undefined;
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
  const write = planFeedSyncChange(type, id, row, readState(sqlite, type, id), now);
  if (write) sqlite.prepare(UPSERT_STATE_SQL).run(...write);
  return Boolean(write);
}

/** The same record for hosts that reach SQLite through a DbPort (the phones); run it inside the row's transaction. */
export async function recordFeedSyncChangePort(db: DbPort, type: FeedSyncObjectType, id: string, now = new Date().toISOString()) {
  const [row] = await db.query<{ payload_json: string }>(FEED_SYNC_PAYLOAD_SQL[type], [id]);
  const [current] = await db.query<CurrentState & { [column: string]: unknown }>(READ_STATE_SQL, [type, id]);
  const write = planFeedSyncChange(type, id, row, current, now);
  if (write) await db.run(UPSERT_STATE_SQL, write);
  return Boolean(write);
}

function planFeedSyncChange(type: FeedSyncObjectType, id: string, row: { payload_json: string } | undefined,
  current: CurrentState | undefined, now: string): [string, string, string, string, string, string | null] | null {
  if (!row) {
    if (!current || current.deleted_at) return null;
    const at = nextTimestamp(now, current.updated_at);
    return [type, id, feedSyncTombstoneHash(type, id), FEED_LOCAL_WRITER, at, at];
  }
  const hash = feedSyncContentHash(type, JSON.parse(row.payload_json) as Record<string, unknown>);
  if (current?.content_hash === hash && !current.deleted_at) return null;
  return [type, id, hash, FEED_LOCAL_WRITER, nextTimestamp(now, current?.updated_at), null];
}

export function recordFeedSyncChanges(sqlite: DatabaseMigrationTarget, type: FeedSyncObjectType, ids: Iterable<string>, now?: string) {
  for (const id of ids) recordFeedSyncChange(sqlite, type, id, now);
}

/** Ids per bulk read; stays under SQLite's default limit of 999 bound parameters. */
export const FEED_SYNC_BULK_CHUNK = 400;

/**
 * `recordFeedSyncChangePort` for many read marks: the current rows and records are read once per chunk of posts
 * instead of once per post, so a phone pays one bridge call for each written record plus a few reads.
 */
export async function recordFeedItemStateChangesPort(db: DbPort, ids: readonly string[], now = new Date().toISOString()) {
  const type = 'feed_item_state';
  for (let start = 0; start < ids.length; start += FEED_SYNC_BULK_CHUNK) {
    const chunk = ids.slice(start, start + FEED_SYNC_BULK_CHUNK);
    const marks = chunk.map(() => '?').join(', ');
    const rows = new Map((await db.query<{ id: string; payload_json: string }>(
      `${FEED_ITEM_STATE_PAYLOAD_SELECT} WHERE item_id IN (${marks})`, chunk)).map((row) => [row.id, row]));
    const states = new Map((await db.query<CurrentState & { object_id: string; [column: string]: unknown }>(
      `SELECT object_id, content_hash, deleted_at, updated_at FROM main.sync_object_state
        WHERE object_type = ? AND object_id IN (${marks})`, [type, ...chunk])).map((row) => [row.object_id, row]));
    const writes: [string, string, string, string | null][] = [];
    for (const id of chunk) {
      const write = planFeedSyncChange(type, id, rows.get(id), states.get(id), now);
      if (write) writes.push([id, write[2], write[4], write[5]]);
    }
    await upsertFeedSyncStatesPort(db, type, writes);
  }
}

/** Rows per set-based write; the rows travel as one JSON parameter, so the bound-parameter limit does not apply. */
export const FEED_SYNC_WRITE_CHUNK = 2000;

/**
 * Writes many sync records with one statement per chunk. Each row takes the high-water mark plus its position, so
 * `state_seq` stays strictly increasing (the sequence trigger raises the mark as rows land, which at worst leaves gaps).
 */
export async function upsertFeedSyncStatesPort(db: DbPort, type: FeedSyncObjectType,
  writes: readonly (readonly [id: string, hash: string, updatedAt: string, deletedAt: string | null])[]) {
  for (let start = 0; start < writes.length; start += FEED_SYNC_WRITE_CHUNK) {
    const chunk = writes.slice(start, start + FEED_SYNC_WRITE_CHUNK);
    await db.run(`INSERT INTO main.sync_object_state
      (object_type, object_id, state_seq, current_version_id, content_hash, last_modified_by_host_name, updated_at, deleted_at, sync_dirty)
      SELECT ?, j.value ->> 0, ${SYNC_STATE_SEQ_BASE_SQL} + j.key + 1, NULL, j.value ->> 1, ?, j.value ->> 2, j.value ->> 3, 1
      FROM json_each(?) j WHERE true ORDER BY j.key
      ON CONFLICT(object_type, object_id) DO UPDATE SET state_seq = excluded.state_seq, content_hash = excluded.content_hash,
        last_modified_by_host_name = excluded.last_modified_by_host_name, updated_at = excluded.updated_at,
        deleted_at = excluded.deleted_at, sync_dirty = 1`, [type, FEED_LOCAL_WRITER, JSON.stringify(chunk)]);
  }
}
