import type { DbPort } from './dbPort.js';
import { loadActiveSyncGroupMerge, SYNC_GROUP_MERGE_NODE_PREFIX,
  SYNC_GROUP_MERGE_TRASHED_PREFIX } from './syncGroupMerge.js';
import { keepMergedTrashLosingText } from './syncGroupMergeTrashAlternatives.js';
import { applySyncNodesWithDbPort } from './syncNodeApplyExecutor.js';
import type { LocalSyncNodeState } from './syncNodeApplyRules.js';
import { isStoredAncestorVersion, loadCurrentSyncNodeRecord } from './syncNodeGraph.js';
import type { SyncNodeRecordMetadata } from './syncNodeRecordSource.js';
import { buildResolutionRecord } from './syncNodeResolution.js';

interface TrashRow {
  [key: string]: unknown;
  current_version_id: string | null; deleted_at: string | null; id: string; parent_id: string | null;
}
type Merge = NonNullable<Awaited<ReturnType<typeof loadActiveSyncGroupMerge>>>;
export interface MergedTrashState { merge: Merge; before: Map<string, TrashRow> }

const CANDIDATE_SQL = `SELECT node.id, node.parent_id, node.deleted_at, node.current_version_id FROM json_each(?) batch
  JOIN nodes node ON node.id = batch.value
  JOIN sync_group_metadata candidate ON candidate.key = '${SYNC_GROUP_MERGE_NODE_PREFIX}' || node.id`;

/** Nodes above the live ones among these that are still in the Trash this device put them in before merging. */
const HIDING_ANCESTORS_SQL = `WITH RECURSIVE above(id) AS (
    SELECT node.parent_id FROM json_each(?) batch JOIN nodes node ON node.id = batch.value WHERE node.deleted_at IS NULL
    UNION SELECT node.parent_id FROM above JOIN nodes node ON node.id = above.id)
  SELECT node.id FROM above JOIN nodes node ON node.id = above.id
  JOIN sync_group_metadata trashed ON trashed.key = '${SYNC_GROUP_MERGE_TRASHED_PREFIX}' || node.id
    AND trashed.value = node.deleted_at`;

/** What the nodes this device brought into the group looked like before a batch reaches them. */
export async function captureMergedTrashState(
  db: DbPort, records: readonly SyncNodeRecordMetadata[]
): Promise<MergedTrashState | null> {
  const merge = await loadActiveSyncGroupMerge(db);
  if (!merge) return null;
  const rows = await db.query<TrashRow>(CANDIDATE_SQL,
    [JSON.stringify([...new Set(records.map((record) => record.object_id))])]);
  return { merge, before: new Map(rows.map((row) => [row.id, row])) };
}

/** A trash from before the merge is allowed to meet the live content it would otherwise reject. */
export async function isMergedTrashMeetingLiveContent(
  db: DbPort, local: LocalSyncNodeState | null, record: SyncNodeRecordMetadata
) {
  if (!local?.deleted_at || record.snapshot.deleted_at) return false;
  const merge = await loadActiveSyncGroupMerge(db);
  if (!merge?.predates(local.deleted_at)) return false;
  return (await db.query(CANDIDATE_SQL, [JSON.stringify([record.object_id])])).length > 0;
}

/**
 * Putting something in the trash before the merge must not take content the other side was still using.
 * Restore it where it was, as a later version every member accepts.
 */
export async function keepMergedNodesOutOfTrash(
  db: DbPort, state: MergedTrashState | null, records: readonly SyncNodeRecordMetadata[],
  settleAlternatives: boolean
) {
  const restoredIds: string[] = [];
  if (!state) return restoredIds;
  const restore = async (nodeId: string) => {
    await restoreFromTrash(db, nodeId, state.before.get(nodeId)?.current_version_id, settleAlternatives);
    restoredIds.push(nodeId);
  };
  for (const [nodeId, before] of state.before) {
    const after = await loadTrashRow(db, nodeId);
    if (!after?.deleted_at || !state.merge.predates(after.deleted_at)) continue;
    if (before.deleted_at && !await otherSideHeldItLive(db, state.merge, before,
      records.filter((record) => record.object_id === nodeId))) continue;
    // A restored node under a trashed folder would stay out of sight.
    for (let row: TrashRow | undefined = after; row?.deleted_at && state.merge.predates(row.deleted_at);
      row = row.parent_id ? await loadTrashRow(db, row.parent_id) : undefined) {
      await restore(row.id);
    }
  }
  // Content the group still shows may arrive live inside it, new to this device or already out of Trash.
  // What the group itself put in the Trash stays there.
  const batchIds = JSON.stringify([...new Set(records.map((record) => record.object_id))]);
  for (const row of await db.query<{ id: string }>(HIDING_ANCESTORS_SQL, [batchIds])) await restore(row.id);
  return restoredIds;
}

async function loadTrashRow(db: DbPort, nodeId: string) {
  const [row] = await db.query<TrashRow>(`SELECT id, parent_id, deleted_at, current_version_id FROM nodes
    WHERE id = ? AND id NOT LIKE 'special-%' AND id NOT LIKE 'welcome-to-foliole%'`, [nodeId]);
  return row;
}

/** The versions this batch added from the other side's own branch are all live. */
async function otherSideHeldItLive(db: DbPort, merge: Merge, before: TrashRow,
  records: readonly SyncNodeRecordMetadata[]) {
  const mine = before.current_version_id;
  if (!mine || !merge.predates(before.deleted_at!)) return false;
  const others = new Set<string>();
  for (const record of records) {
    const versionId = record.version_id;
    if (!versionId || versionId === mine || await isStoredAncestorVersion(db, versionId, mine)) continue;
    const joinsMine = await isStoredAncestorVersion(db, mine, versionId);
    for (const other of joinsMine ? record.parent_version_ids ?? [] : [versionId]) {
      if (other !== mine && !await isStoredAncestorVersion(db, other, mine)) others.add(other);
    }
  }
  for (const versionId of others) {
    // History bodies may already be retired, so read only the state the version recorded.
    const [version] = await db.query<{ deleted_at: string | null }>(
      "SELECT json_extract(snapshot_json, '$.deleted_at') AS deleted_at FROM node_sync_versions WHERE version_id = ?",
      [versionId]);
    if (!version || version.deleted_at) return false;
  }
  return others.size > 0;
}

async function restoreFromTrash(db: DbPort, nodeId: string, mine: string | null | undefined,
  settleAlternatives: boolean) {
  const [row] = await db.query<{ sync_dirty: number }>('SELECT sync_dirty FROM nodes WHERE id = ?', [nodeId]);
  const current = row?.sync_dirty === 1 ? null : await loadCurrentSyncNodeRecord(db, nodeId);
  if (!current) {
    // An edit not yet versioned lives only in the rows; the local version pass covers the restore too.
    await db.run('UPDATE nodes SET deleted_at = NULL, sync_dirty = 1 WHERE id = ?', [nodeId]);
  } else {
    const restored = buildResolutionRecord([current], current, current.body_text ?? current.snapshot.content ?? '',
      { ...current.snapshot, deleted_at: null });
    const applied = await applySyncNodesWithDbPort(db, [restored],
      { enqueueSearchInvalidations: false, operation: 'local_restore' });
    if (!applied.appliedIds.includes(nodeId)) throw new Error(`sync_group_merge_trash_not_restored:${nodeId}`);
    if (mine) await keepMergedTrashLosingText(db, current, mine, settleAlternatives);
  }
  await db.run('UPDATE sync_group_metadata SET value = ?, updated_at = ? WHERE key = ?',
    [JSON.stringify({ restored: true }), new Date().toISOString(), `${SYNC_GROUP_MERGE_NODE_PREFIX}${nodeId}`]);
}
