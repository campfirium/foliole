import type { SyncGroupRestoreEvent } from '../../platform/syncGroupRestoreContract.js';
import type { SyncGroupMergeConflictTitles } from '../localization/syncGroupMergeConflictTitles.js';

import type { DbParams, DbPort } from './dbPort.js';
import { SYNC_GROUP_COMPLETED_ADOPTION_KEY, type SyncGroupLocalAdoption } from './syncGroupLocalAdoption.js';
import { SYNC_GROUP_MERGE_READWISE_STATEMENTS,
  syncGroupMergeKeptReadwiseStatements } from './syncGroupMergeReadwise.js';
import { SYNC_GROUP_MERGE_SEARCH_ALIASES_STATEMENT } from './syncGroupMergeSearchAliases.js';
import { reclaimTombstoneStatements } from './syncHistoryCollectionSql.js';

export const SYNC_GROUP_MERGE_KEY = 'sync_group_merge';
/** Names the node of the conflict folder (`root`) and of each reason index, once created. */
export const SYNC_GROUP_MERGE_INDEX_PREFIX = 'sync_group_merge_index:';
/** Permanent deletions this library made before joining; a merge must not carry them into the group. */
export const SYNC_GROUP_MERGE_TOMBSTONES_SQL = `SELECT node_id FROM node_sync_tombstones tomb
  WHERE NOT EXISTS (SELECT 1 FROM nodes WHERE id = tomb.node_id) ORDER BY node_id`;

/** One row per node held when this device merged; the value names the copy that kept it, once needed. */
export const SYNC_GROUP_MERGE_NODE_PREFIX = 'sync_group_merge_node:';
/** One row per node this device had permanently deleted before merging, in case the group still has it. */
export const SYNC_GROUP_MERGE_DISCARDED_PREFIX = 'sync_group_merge_discarded:';
/** One row per node that was in this device's Trash when it merged; the value is when it went there. */
export const SYNC_GROUP_MERGE_TRASHED_PREFIX = 'sync_group_merge_trashed:';

/** Devices set their clocks automatically; this only absorbs their remaining difference. */
export const SYNC_GROUP_MERGE_CLOCK_MARGIN_MS = 10 * 60 * 1000;
/** The ledger of the current library epoch; one left over from an earlier membership no longer applies. */
export const SYNC_GROUP_MERGE_LEDGER_SQL = `SELECT ledger.value FROM sync_group_metadata ledger
  JOIN node_version_local_proof_state proof ON proof.singleton_id = 1
    AND proof.library_epoch = json_extract(ledger.value, '$.libraryEpoch')
  WHERE ledger.key = '${SYNC_GROUP_MERGE_KEY}'`;

/** Built-in content shares its identity across every library, so a merge neither copies nor restores it. */
const SYNC_GROUP_MERGE_FIXED_NODES_SQL = "id NOT LIKE 'special-%' AND id NOT LIKE 'welcome-to-foliole%'";

/** The merge this library is still settling in the group it currently belongs to. */
export async function loadActiveSyncGroupMerge(db: DbPort) {
  const [ledger] = await db.query<{ value: string }>(SYNC_GROUP_MERGE_LEDGER_SQL);
  if (!ledger) return null;
  const [local] = await db.query<{ group_id: string }>(
    "SELECT group_id FROM sync_group_local_state WHERE singleton_id = 1 AND state = 'active'");
  if (!local) return null;
  return {
    ...(JSON.parse(ledger.value) as {
      committedAt: string; conflictTitles: SyncGroupMergeConflictTitles; libraryEpoch: string;
    }),
    predates: (at: string) => predatesSyncGroupMerge(ledger.value, local.group_id, at)
  };
}

/** Matches while the merging device of the given group has not yet completed a round. */
export const SYNC_GROUP_MERGE_UNSETTLED_SQL = `${SYNC_GROUP_MERGE_LEDGER_SQL}
  AND json_extract(ledger.value, '$.groupId') = ?
  AND json_extract(ledger.value, '$.firstRoundCompletedAt') IS NULL`;

/** Records the first time the merging device's database round with the group ended without a difference. */
export const SYNC_GROUP_MERGE_SETTLE_SQL = `UPDATE sync_group_metadata
  SET value = json_set(value, '$.firstRoundCompletedAt', ?)
  WHERE key = '${SYNC_GROUP_MERGE_KEY}' AND json_extract(value, '$.groupId') = ?
    AND json_extract(value, '$.firstRoundCompletedAt') IS NULL`;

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
  conflictTitles: SyncGroupMergeConflictTitles;
  /** The group never set up Readwise, so the joining library's setup stays. */
  keepOwnReadwiseSetup?: boolean;
  /** The restore the approving device held, `null` when it held none; absent when it did not say. */
  restoreBaseline?: SyncGroupRestoreEvent | null | undefined;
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
    SYNC_GROUP_MERGE_SEARCH_ALIASES_STATEMENT,
    ...(input.keepOwnReadwiseSetup
      ? syncGroupMergeKeptReadwiseStatements(committedAt) : SYNC_GROUP_MERGE_READWISE_STATEMENTS),
    // Removals made while apart say nothing about what the group holds.
    { sql: `DELETE FROM sync_object_state WHERE object_type IN ('import_source', 'external_document')
      AND deleted_at IS NOT NULL`, params: [] },
    { sql: 'UPDATE node_version_local_proof_state SET library_epoch = ?, proof_revision = 0 WHERE singleton_id = 1',
      params: [adoption.libraryEpoch] },
    { sql: `DELETE FROM sync_group_metadata WHERE key >= '${SYNC_GROUP_MERGE_NODE_PREFIX}'
      AND key < 'sync_group_merge_node;'`, params: [] },
    { sql: `INSERT INTO sync_group_metadata (key, value, updated_at)
      SELECT '${SYNC_GROUP_MERGE_NODE_PREFIX}' || id, '', ? FROM nodes WHERE ${SYNC_GROUP_MERGE_FIXED_NODES_SQL}`,
      params: [committedAt] },
    { sql: `DELETE FROM sync_group_metadata WHERE key >= '${SYNC_GROUP_MERGE_TRASHED_PREFIX}'
      AND key < 'sync_group_merge_trashed;'`, params: [] },
    { sql: `INSERT INTO sync_group_metadata (key, value, updated_at)
      SELECT '${SYNC_GROUP_MERGE_TRASHED_PREFIX}' || id, deleted_at, ? FROM nodes
      WHERE deleted_at IS NOT NULL AND ${SYNC_GROUP_MERGE_FIXED_NODES_SQL}`, params: [committedAt] },
    { sql: `DELETE FROM sync_group_metadata WHERE key >= '${SYNC_GROUP_MERGE_DISCARDED_PREFIX}'
      AND key < 'sync_group_merge_discarded;'`, params: [] },
    { sql: `INSERT INTO sync_group_metadata (key, value, updated_at)
      SELECT '${SYNC_GROUP_MERGE_DISCARDED_PREFIX}' || value, '', ? FROM json_each(?)`,
      params: [committedAt, JSON.stringify(discarded)] },
    { sql: `DELETE FROM sync_group_metadata WHERE key >= '${SYNC_GROUP_MERGE_INDEX_PREFIX}'
      AND key < 'sync_group_merge_index;'`, params: [] },
    { sql: SAVE_METADATA_SQL, params: [SYNC_GROUP_COMPLETED_ADOPTION_KEY, JSON.stringify(adoption), committedAt] },
    { sql: SAVE_METADATA_SQL, params: [SYNC_GROUP_MERGE_KEY, JSON.stringify({ groupId: adoption.groupId,
      libraryEpoch: adoption.libraryEpoch, committedAt, conflictTitles: input.conflictTitles,
      restoreBaseline: input.restoreBaseline }),
      committedAt] }
  ];
}
