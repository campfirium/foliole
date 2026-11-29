import type { DbPort } from './dbPort.js';
import {
  type loadActiveSyncGroupMerge, SYNC_GROUP_MERGE_DISCARDED_PREFIX, SYNC_GROUP_MERGE_NODE_PREFIX
} from './syncGroupMerge.js';
import { fileMergeConflicts, type MergeConflictReason } from './syncGroupMergeConflictFolders.js';
import type { SyncNodeRecordMetadata } from './syncNodeRecordSource.js';

type Merge = NonNullable<Awaited<ReturnType<typeof loadActiveSyncGroupMerge>>>;
export interface Recovered { members: Map<string, MergeConflictReason>; replaced: Map<string, string> }
interface MemberRow {
  [key: string]: unknown;
  anchor_link: string | null; deleted_at: string | null; id: string; kind: string; parent_id: string | null;
  virtual_filter: string | null;
}

/** One member sits in one index; within a batch the earlier reason wins. */
const REASON_RANK: Record<MergeConflictReason, number> = { kept: 0, discarded: 1, restored: 2 };

/**
 * Collects what the merge brought back into manual indexes by reason, leaving every node where it is.
 * Returns the nodes written here.
 */
export async function collectMergeRecoveredNodes(db: DbPort, merge: Merge | undefined,
  records: readonly SyncNodeRecordMetadata[], restoredIds: readonly string[]) {
  if (!merge) return [];
  const recovered = await takeRecovered(db, [...new Set([...records.map((record) => record.object_id), ...restoredIds])]);
  return recovered.members.size ? fileMergeConflicts(db, merge, recovered) : [];
}

/** Reads the merge rows of these nodes by key and marks each recovery as handled. */
async function takeRecovered(db: DbPort, nodeIds: string[]): Promise<Recovered> {
  const ids = JSON.stringify(nodeIds);
  const rows = await db.query<{ key: string; value: string }>(`SELECT key, value FROM sync_group_metadata
    WHERE key IN (SELECT '${SYNC_GROUP_MERGE_NODE_PREFIX}' || value FROM json_each(?)
      UNION ALL SELECT '${SYNC_GROUP_MERGE_DISCARDED_PREFIX}' || value FROM json_each(?))`, [ids, ids]);
  const recovered: Recovered = { members: new Map(), replaced: new Map() };
  for (const row of rows) {
    const state = JSON.parse(row.value || '{}') as { indexed?: boolean; kept?: string; restored?: boolean };
    const discarded = row.key.startsWith(SYNC_GROUP_MERGE_DISCARDED_PREFIX);
    const original = row.key.slice(row.key.indexOf(':') + 1);
    const nodeId = discarded || state.restored ? original : state.kept;
    if (state.indexed || !nodeId) continue;
    const member = await findMember(db, nodeId);
    // Content this device had deleted is recovered only once it has actually arrived.
    if (discarded && member === undefined) continue;
    if (member) {
      addMember(recovered, member, discarded ? 'discarded' : state.kept ? 'kept' : 'restored');
      if (state.kept) recovered.replaced.set(original, member);
    }
    await db.run('UPDATE sync_group_metadata SET value = ?, updated_at = ? WHERE key = ?',
      [JSON.stringify({ ...state, indexed: true }), new Date().toISOString(), row.key]);
  }
  return recovered;
}

function addMember(recovered: Recovered, member: string, reason: MergeConflictReason) {
  const current = recovered.members.get(member);
  if (!current || REASON_RANK[reason] < REASON_RANK[current]) recovered.members.set(member, reason);
}

async function loadMemberRow(db: DbPort, nodeId: string) {
  const [row] = await db.query<MemberRow>(`SELECT id, parent_id, kind, anchor_link, deleted_at, virtual_filter
    FROM nodes WHERE id = ? AND id NOT LIKE 'special-%' AND id NOT LIKE 'welcome-to-foliole%'`, [nodeId]);
  return row;
}

/**
 * An index lists topics and folders, so extracts and items are listed by their source.
 * Undefined means the node is not here and live; null means it has nothing an index can list.
 */
async function findMember(db: DbPort, nodeId: string) {
  let row = await loadMemberRow(db, nodeId);
  if (!row || row.deleted_at) return undefined;
  while (row && (row.anchor_link || row.kind === 'item')) {
    row = row.parent_id ? await loadMemberRow(db, row.parent_id) : undefined;
  }
  return row && !row.deleted_at && !row.virtual_filter ? row.id : null;
}
