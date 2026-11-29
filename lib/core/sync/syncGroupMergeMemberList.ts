import type { DbPort } from './dbPort.js';
import { SYNC_GROUP_MERGE_INDEX_PREFIX, SYNC_GROUP_MERGE_NODE_PREFIX } from './syncGroupMerge.js';
import { loadLocalHostName, writeVersion } from './syncGroupMergeNodeKeep.js';
import { loadCurrentSyncNodeRecord } from './syncNodeGraph.js';
import { buildResolutionRecord } from './syncNodeResolution.js';

/** Writes a new member list as an ordinary change of that node, so it reaches the group. */
export async function saveMergedMemberList(db: DbPort, node: { id: string; sync_dirty: number },
  members: readonly string[]) {
  const order = JSON.stringify(members);
  const now = new Date().toISOString();
  const current = node.sync_dirty === 1 ? null : await loadCurrentSyncNodeRecord(db, node.id);
  if (!current) {
    await db.run('UPDATE nodes SET manual_child_order = ?, updated_at = ?, sync_dirty = 1 WHERE id = ?',
      [order, now, node.id]);
    return;
  }
  const author = { tx: db, index: false, hostName: await loadLocalHostName(db), now };
  await writeVersion(author, buildResolutionRecord([current], current, current.body_text ?? '',
    { ...current.snapshot, manual_child_order: order, updated_at: now }));
}

const KEPT_SQL = `SELECT 1 AS value FROM json_each(?) object
  JOIN sync_group_metadata kept ON kept.key = '${SYNC_GROUP_MERGE_NODE_PREFIX}' || object.value
  WHERE json_extract(NULLIF(kept.value, ''), '$.kept') IS NOT NULL LIMIT 1`;

/** Lists naming a renumbered original. The conflict indexes settle their own members. */
const STALE_LISTS_SQL = `SELECT node.id, node.manual_child_order AS members, node.sync_dirty,
  (SELECT json_group_object(member.value, json_extract(kept.value, '$.kept'))
    FROM json_each(node.manual_child_order) member
    JOIN sync_group_metadata kept ON kept.key = '${SYNC_GROUP_MERGE_NODE_PREFIX}' || member.value
    WHERE json_extract(NULLIF(kept.value, ''), '$.kept') IS NOT NULL) AS replaced
  FROM nodes node WHERE node.manual_child_order IS NOT NULL
    AND node.id NOT IN (SELECT value FROM sync_group_metadata
      WHERE key >= '${SYNC_GROUP_MERGE_INDEX_PREFIX}' AND key < 'sync_group_merge_index;')`;

/**
 * Manual indexes, Dives and hand-sorted folders follow the kept copy. A batch that renumbered something
 * checks every list; otherwise only the lists it carried, which may have arrived after the copy was made.
 */
export async function followMergedCopiesInLists(db: DbPort, nodeIds: readonly string[]) {
  const ids = JSON.stringify([...new Set(nodeIds)]);
  const renumbered = (await db.query(KEPT_SQL, [ids])).length > 0;
  const lists = await db.query<{ id: string; members: string; replaced: string; sync_dirty: number }>(
    renumbered ? STALE_LISTS_SQL : `${STALE_LISTS_SQL} AND node.id IN (SELECT value FROM json_each(?))`,
    renumbered ? [] : [ids]);
  const written: string[] = [];
  for (const list of lists) {
    const replaced = JSON.parse(list.replaced) as Record<string, string>;
    if (!Object.keys(replaced).length) continue;
    const members = (JSON.parse(list.members) as string[]).map((id) => replaced[id] ?? id);
    await saveMergedMemberList(db, list, [...new Set(members)]);
    written.push(list.id);
  }
  return written;
}
