import type { DbPort } from './dbPort.js';
import { SYNC_GROUP_MERGE_CLOCK_MARGIN_MS, SYNC_GROUP_MERGE_DISCARDED_PREFIX, SYNC_GROUP_MERGE_INDEX_PREFIX,
  SYNC_GROUP_MERGE_KEY, SYNC_GROUP_MERGE_LEDGER_SQL, SYNC_GROUP_MERGE_NODE_PREFIX,
  SYNC_GROUP_MERGE_TRASHED_PREFIX } from './syncGroupMerge.js';

/** Rows without a copy are one per node held at the merge, so they leave in short batches. */
export const SYNC_GROUP_MERGE_RELEASE_BATCH = 1000;

const rows = (prefix: string) => `(key >= '${prefix}' AND key < '${prefix.slice(0, -1)};')`;
const NODES = rows(SYNC_GROUP_MERGE_NODE_PREFIX);
const INDEXES = rows(SYNC_GROUP_MERGE_INDEX_PREFIX);
const DISCARDED = rows(SYNC_GROUP_MERGE_DISCARDED_PREFIX);
const TRASHED = rows(SYNC_GROUP_MERGE_TRASHED_PREFIX);

/** Most libraries never merged, and this runs with every cleanup batch. */
const ANY_SQL = `SELECT 1 AS found FROM sync_group_metadata
  WHERE key = '${SYNC_GROUP_MERGE_KEY}' OR ${NODES} OR ${INDEXES} OR ${DISCARDED} OR ${TRASHED} LIMIT 1`;

/** When this device last wrote something for the merge that the group still has to receive. */
const LAST_AUTHORED_SQL = `SELECT MAX(updated_at) AS at FROM sync_group_metadata
  WHERE (${NODES} OR ${INDEXES}) AND value <> ''`;

const REMAINING_SQL = `DELETE FROM sync_group_metadata WHERE key IN (SELECT key FROM sync_group_metadata
  WHERE ${NODES} OR ${DISCARDED} OR ${TRASHED} LIMIT ?)`;

/**
 * The ledger stops mattering once the group line passed both the merge, so no member can still send
 * anything from before it, and everything this device wrote for the merge, so every member has it.
 */
async function stillSettling(db: DbPort, groupId: string, horizon: string) {
  const [ledger] = await db.query<{ value: string }>(SYNC_GROUP_MERGE_LEDGER_SQL);
  if (!ledger) return false;
  const merge = JSON.parse(ledger.value) as { groupId: string; committedAt: string };
  if (merge.groupId !== groupId) return false;
  const [authored] = await db.query<{ at: string | null }>(LAST_AUTHORED_SQL);
  const line = Date.parse(horizon);
  return line <= Date.parse(merge.committedAt) + SYNC_GROUP_MERGE_CLOCK_MARGIN_MS ||
    Boolean(authored?.at && line <= Date.parse(authored.at));
}

/**
 * Drops one batch of a settled merge, or of one left by an earlier membership, and returns its size.
 * The ledger and everything that still changes behaviour leave first, together.
 */
export async function releaseSettledSyncGroupMerge(db: DbPort, groupId: string, horizon: string) {
  if (!(await db.query(ANY_SQL)).length || await stillSettling(db, groupId, horizon)) return 0;
  await db.run(`DELETE FROM sync_group_metadata
    WHERE key = '${SYNC_GROUP_MERGE_KEY}' OR ${INDEXES} OR (${NODES} AND value <> '')`);
  return (await db.run(REMAINING_SQL, [SYNC_GROUP_MERGE_RELEASE_BATCH])).changes;
}
