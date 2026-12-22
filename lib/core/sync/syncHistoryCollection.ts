import type { DbPort } from './dbPort.js';
import { loadSyncGroupHistoryHorizon } from './syncGroupCoverageStore.js';
import { syncGroupLocalPublicationBlockReason } from './syncGroupLocalAdoption.js';
import { releaseSettledSyncGroupMerge, SYNC_GROUP_MERGE_RELEASE_BATCH } from './syncGroupMergeRelease.js';
import {
  RECLAIMABLE_HISTORY_SQL,
  RECLAIMABLE_TOMBSTONES_SQL,
  reclaimHistoryStatements,
  reclaimTombstoneStatements
} from './syncHistoryCollectionSql.js';
import { FEED_DATABASE_SQL, RECLAIM_STATE_TOMBSTONE_STATEMENTS, reclaimableStateTombstonesSql,
  WATCHED_FOLDER_TABLE_SQL } from './syncStateTombstoneCollectionSql.js';

/** Each batch is its own short write so sync and edits are never held behind a large first cleanup. */
const BATCH = 200;

/**
 * Every completed round moves the group line, so history leaves in whole UTC days. All members derive the same
 * cutoff from the line: with cutoffs of their own, one could offer back a deletion another had just reclaimed.
 */
async function loadCollectionCutoff(db: DbPort, groupId: string) {
  const horizon = await loadSyncGroupHistoryHorizon(db, groupId);
  return horizon && `${horizon.slice(0, 10)}T00:00:00.000Z`;
}

type Write = <T>(write: (db: DbPort) => Promise<T>) => Promise<T>;

async function reclaimBatch(db: DbPort, groupId: string, settledCutoff: string | undefined) {
  if (await syncGroupLocalPublicationBlockReason(db)) return null;
  const cutoff = await loadCollectionCutoff(db, groupId);
  if (!cutoff || cutoff === settledCutoff) return null;
  const versions = (await db.query<{ version_id: string }>(RECLAIMABLE_HISTORY_SQL, [cutoff, BATCH]))
    .map(row => row.version_id);
  if (versions.length) for (const sql of reclaimHistoryStatements(versions)) await db.run(sql, versions);
  const tombstones = (await db.query<{ node_id: string }>(RECLAIMABLE_TOMBSTONES_SQL, [cutoff, BATCH]))
    .map(row => row.node_id);
  if (tombstones.length) for (const sql of reclaimTombstoneStatements(tombstones)) await db.run(sql, tombstones);
  const marks = await reclaimStateTombstones(db, cutoff);
  const merge = await releaseSettledSyncGroupMerge(db, groupId, cutoff);
  return { versions: versions.length, tombstones: tombstones.length + marks, merge, cutoff };
}

async function reclaimStateTombstones(db: DbPort, cutoff: string) {
  const hasWatchedFolders = (await db.query(WATCHED_FOLDER_TABLE_SQL)).length > 0;
  const hasFeed = (await db.query(FEED_DATABASE_SQL)).length > 0;
  const marks = await db.query<{ object_type: string; object_id: string }>(
    reclaimableStateTombstonesSql(hasWatchedFolders, hasFeed), [cutoff, BATCH]);
  for (const mark of marks) for (const sql of RECLAIM_STATE_TOMBSTONE_STATEMENTS) {
    await db.run(sql, [mark.object_type, mark.object_id]);
  }
  return marks.length;
}

/**
 * Cutoffs a caller has already drained, keyed by its own choice of group and library.
 * A drained cutoff is not scanned again; history released under it, or a deletion offered back, waits for
 * the next day's cutoff, which is only a storage delay.
 */
export type SettledSyncHistoryCutoffs = Map<string, string>;

/**
 * After a completed round: drop history, deletions and merge records that every active member is past.
 * Nothing is coordinated with peers; history no longer takes part in comparison.
 */
export async function collectSyncGroupHistory(write: Write, groupId: string,
  settled?: { cutoffs: SettledSyncHistoryCutoffs; key: string }) {
  const total = { versions: 0, tombstones: 0 };
  for (;;) {
    const batch = await write(db => db.transaction(tx => reclaimBatch(tx, groupId, settled?.cutoffs.get(settled.key))));
    if (!batch) return total;
    total.versions += batch.versions;
    total.tombstones += batch.tombstones;
    if (batch.versions < BATCH && batch.tombstones < BATCH && batch.merge < SYNC_GROUP_MERGE_RELEASE_BATCH) {
      settled?.cutoffs.set(settled.key, batch.cutoff);
      return total;
    }
  }
}
