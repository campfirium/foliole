// A device that rehomes a node while applying (a child of a permanently deleted folder goes to Inbox) only marks it
// dirty. Until it becomes a version, no peer learns the new place and every successor of the node is refused.
// Desktop versions every dirty node before each sync read and write. The phone takes only the marks that change where
// a node is: a mark that merely records an anchor check stays local (see syncNodeLocalAnchorRepair).
import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { resolveNodeBody } from '../database/nodeBodyResolution.js';
import { buildNodeSyncSnapshotFromRow, computeNodeSyncVersionHashFromRow, NODE_SYNC_VERSION_SOURCE_COLUMNS,
  nodeVersionTextSelection, type NodeSyncVersionSourceRow } from '../database/nodeSyncVersionRow.js';
import { VIRTUAL_ROOT_NODE_ID } from '../database/specialNodeIds.js';

import type { DbPort, DbRow } from './dbPort.js';
import { createOpaqueVersionRef } from './opaqueSyncRefs.js';
import { loadAppliedNodeMutationState, localOriginStatements } from './syncNodeAppliedMutationState.js';
import { buildRemoteNodeVersionUpsert } from './syncNodeApplyStatements.js';
import { appliedNodeSyncStateStatement } from './syncNodeStateApplyExecutor.js';

// The first condition lets SQLite use the dirty-or-unversioned partial index.
const UNPUBLISHED_SQL = `SELECT n.id FROM nodes n LEFT JOIN node_sync_versions v ON v.version_id = n.current_version_id
  WHERE (n.sync_dirty = 1 OR n.current_version_id IS NULL) AND n.sync_dirty = 1 AND n.id != ?
    AND (n.current_version_id IS NULL OR (v.version_id IS NOT NULL AND (
      json_extract(v.snapshot_json, '$.parent_id') IS NOT n.parent_id
      OR json_extract(v.snapshot_json, '$.deleted_at') IS NOT n.deleted_at
      OR json_extract(v.snapshot_json, '$.manual_child_order') IS NOT n.manual_child_order)))
  ORDER BY n.updated_at, n.id`;

export async function loadUnpublishedNodePlacements(db: DbPort) {
  return (await db.query<DbRow & { id: string }>(UNPUBLISHED_SQL, [VIRTUAL_ROOT_NODE_ID])).map(row => row.id);
}

/** Stores each such node as this host's next version of it; returns the node ids. */
export async function publishNodePlacements(db: DbPort, hostName: string, createId: () => string) {
  const now = new Date().toISOString();
  return db.transaction(async tx => {
    const nodeIds = await loadUnpublishedNodePlacements(tx);
    for (const nodeId of nodeIds) await publishNode(tx, nodeId, hostName, createOpaqueVersionRef(createId()), now);
    return nodeIds;
  });
}

async function publishNode(tx: DbPort, nodeId: string, hostName: string, versionId: string, now: string) {
  const [row] = await tx.query<NodeSyncVersionSourceRow & DbRow>(
    `SELECT ${NODE_SYNC_VERSION_SOURCE_COLUMNS} FROM nodes WHERE nodes.id = ?`, [nodeId]);
  if (!row) return;
  const parentId = row.current_version_id;
  const [parent] = parentId ? await tx.query<DbRow & { snapshot_json: string; body_text: string | null; created_at: string }>(
    'SELECT snapshot_json, body_text, created_at FROM node_sync_versions WHERE version_id = ?', [parentId]) : [];
  const body = resolveNodeBody(row).content;
  const resolved = { ...row, content: body };
  const record: NativeSyncNodeRecord = {
    ancestor_version_ids: [], body_text: body, content_hash: computeNodeSyncVersionHashFromRow(resolved, nodeId),
    host_name: hostName, object_id: nodeId, object_type: 'node', parent_version_id: parentId,
    parent_version_ids: parentId ? [parentId] : [], updated_at: row.updated_at, version_created_at: now,
    version_id: versionId, snapshot: { ...buildNodeSyncSnapshotFromRow(resolved, nodeId),
      text_selection: nodeVersionTextSelection(parent, parentId, body, versionId, now) }
  };
  const statement = buildRemoteNodeVersionUpsert(record)!;
  await tx.run(statement.sql, statement.params);
  if (parentId) await tx.run(
    'INSERT INTO node_sync_version_parents (version_id, parent_version_id, ordinal) VALUES (?, ?, 0)', [versionId, parentId]);
  for (const origin of localOriginStatements(versionId)) await tx.run(origin.sql, origin.params);
  const state = await loadAppliedNodeMutationState(tx, nodeId, 'local_mutation');
  await tx.run('UPDATE nodes SET current_version_id = ?, last_modified_by_host_name = ?, sync_dirty = 0 WHERE id = ?',
    [versionId, hostName, nodeId]);
  const applied = appliedNodeSyncStateStatement(record, state);
  await tx.run(applied.sql, applied.params);
}
