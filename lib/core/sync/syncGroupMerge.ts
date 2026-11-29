import type { DbParams } from './dbPort.js';
import { SYNC_GROUP_COMPLETED_ADOPTION_KEY, type SyncGroupLocalAdoption } from './syncGroupLocalAdoption.js';
import { reclaimTombstoneStatements } from './syncHistoryCollectionSql.js';

export const SYNC_GROUP_MERGE_KEY = 'sync_group_merge';
/** Permanent deletions this library made before joining; a merge must not carry them into the group. */
export const SYNC_GROUP_MERGE_TOMBSTONES_SQL = `SELECT node_id FROM node_sync_tombstones tomb
  WHERE NOT EXISTS (SELECT 1 FROM nodes WHERE id = tomb.node_id) ORDER BY node_id`;

/** One row per node held when this device merged; the value names the copy that kept it, once needed. */
export const SYNC_GROUP_MERGE_NODE_PREFIX = 'sync_group_merge_node:';

/** Devices set their clocks automatically; this only absorbs their remaining difference. */
export const SYNC_GROUP_MERGE_CLOCK_MARGIN_MS = 10 * 60 * 1000;
/** The ledger of the current library epoch; one left over from an earlier membership no longer applies. */
export const SYNC_GROUP_MERGE_LEDGER_SQL = `SELECT ledger.value FROM sync_group_metadata ledger
  JOIN node_version_local_proof_state proof ON proof.singleton_id = 1
    AND proof.library_epoch = json_extract(ledger.value, '$.libraryEpoch')
  WHERE ledger.key = '${SYNC_GROUP_MERGE_KEY}'`;

/** Whether something the group did at the given time already happened when this device merged into it. */
export function predatesSyncGroupMerge(ledger: string | null | undefined, groupId: string, at: string) {
  if (!ledger) return false;
  const merge = JSON.parse(ledger) as { groupId: string; committedAt: string };
  return merge.groupId === groupId &&
    Date.parse(at) < Date.parse(merge.committedAt) + SYNC_GROUP_MERGE_CLOCK_MARGIN_MS;
}

const SAVE_METADATA_SQL = `INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
const DELETION_BATCH = 500;

/**
 * Everything a merging join writes, to run in the join transaction. The new library epoch and the completed
 * adoption make members accept this device afresh, including ones that remember an earlier membership.
 */
export function syncGroupMergeStatements(input: {
  adoption: SyncGroupLocalAdoption; committedAt: string; discardedNodeIds: readonly string[];
}): { sql: string; params: DbParams }[] {
  const { adoption, committedAt } = input;
  const discarded = [...input.discardedNodeIds];
  const batches = Array.from({ length: Math.ceil(discarded.length / DELETION_BATCH) },
    (_, index) => discarded.slice(index * DELETION_BATCH, (index + 1) * DELETION_BATCH));
  return [
    ...batches.flatMap((ids) => reclaimTombstoneStatements(ids).map((sql) => ({ sql, params: ids }))),
    { sql: 'DELETE FROM sync_group_restore_events WHERE group_id = ?', params: [adoption.groupId] },
    { sql: 'DELETE FROM sync_group_metadata WHERE key = ?', params: [`sync_group_coverage:${adoption.groupId}`] },
    { sql: 'DELETE FROM node_version_device_revisions WHERE group_id = ?', params: [adoption.groupId] },
    { sql: 'DELETE FROM node_version_local_source_revisions', params: [] },
    { sql: 'UPDATE node_version_local_proof_state SET library_epoch = ?, proof_revision = 0 WHERE singleton_id = 1',
      params: [adoption.libraryEpoch] },
    { sql: `DELETE FROM sync_group_metadata WHERE key >= '${SYNC_GROUP_MERGE_NODE_PREFIX}'
      AND key < 'sync_group_merge_node;'`, params: [] },
    { sql: `INSERT INTO sync_group_metadata (key, value, updated_at)
      SELECT '${SYNC_GROUP_MERGE_NODE_PREFIX}' || id, '', ? FROM nodes WHERE id NOT LIKE 'special-%'`,
      params: [committedAt] },
    { sql: SAVE_METADATA_SQL, params: [SYNC_GROUP_COMPLETED_ADOPTION_KEY, JSON.stringify(adoption), committedAt] },
    { sql: SAVE_METADATA_SQL, params: [SYNC_GROUP_MERGE_KEY, JSON.stringify({ groupId: adoption.groupId,
      libraryEpoch: adoption.libraryEpoch, committedAt, discardedNodeIds: discarded }), committedAt] }
  ];
}
