import type { NativeSyncNodeRecord } from '../../platform/nativeSyncContract.js';
import { bodyPartPrefix } from '../database/bodyPartitionIdentity.js';
import { RETIRE_NODE_CHILD_STATE_SQL } from '../database/nodeChildStateSql.js';
import { recomputeNodeReviewWithDb } from '../database/reviewProjection.js';
import { computeSyncContentHash } from '../database/syncState.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';

import { readCurrentParentOrderWithDbPort, saveLocalCurrentParentOrderWithDbPort } from './currentParentOrderStore.js';
import type { DbPort, DbRow } from './dbPort.js';
import { unionNodeVersionAncestors } from './nodeVersionAncestry.js';
import { createOpaqueVersionRef } from './opaqueSyncRefs.js';
import { loadActiveSyncGroupMerge, SYNC_GROUP_MERGE_NODE_PREFIX } from './syncGroupMerge.js';
import { moveMergedNodeReferences } from './syncGroupMergeReferences.js';
import { reclaimTombstoneStatements } from './syncHistoryCollectionSql.js';
import { applySyncNodesWithDbPort } from './syncNodeApplyExecutor.js';
import { loadCurrentSyncNodeRecord } from './syncNodeGraph.js';
import { hashText } from './syncNodeResolution.js';
import { canonicalResolutionJson } from './syncNodeResolutionMetadata.js';
import { enqueueAppliedNodeDeleteSearchInvalidation } from './syncNodeSearchInvalidations.js';
import { LOCAL_NODE_CLEANUP_TARGETS } from './syncNodeTombstoneApply.js';
import { readTopicAlternativeRecords, writeTopicAlternative } from './topicAlternativeStore.js';

interface KeepResult { appliedIds: string[]; workspaceStructureChanged: boolean }
interface LocalNode extends DbRow {
  anchor_source_version_id: string | null; current_version_id: string | null; id: string;
  parent_id: string | null; sync_dirty: number;
}
interface Keep {
  tx: DbPort; hostName: string; now: string; index: boolean; result: KeepResult;
}

const NODE_SQL = `SELECT id, parent_id, current_version_id, sync_dirty, anchor_source_version_id
  FROM nodes WHERE`;

/**
 * Content this device already held when it merged must not disappear because the group had permanently
 * deleted the same identity earlier. Copy it under a new identity, then let the deletion apply as usual.
 */
export async function keepMergedNodeBeforeDeletion(
  tx: DbPort, record: NativeSyncNodeRecord, result: KeepResult, index: boolean
) {
  const deletedAt = record.snapshot.deleted_at;
  if (!deletedAt || !record.version_id || !record.host_name || !record.content_hash) return;
  const libraryEpoch = await mergeEpochFor(tx, record.object_id, deletedAt);
  if (!libraryEpoch) return;
  const [node] = await tx.query<LocalNode>(`${NODE_SQL} id = ?`, [record.object_id]);
  if (!node) return;
  const keep = { tx, hostName: await loadLocalHostName(tx), now: new Date().toISOString(), index, result };
  const keptId = await keptIdentity(tx, libraryEpoch, node);
  await copyUnderIdentity(keep, node, keptId);
  await markKept(keep, node, keptId);
  await renameBodyParts(keep, node.id, keptId);
  result.appliedIds.push(keptId);
  result.workspaceStructureChanged = true;
}

function isBodyPartOf(node: Pick<LocalNode, 'id' | 'parent_id'>) {
  return !!node.parent_id && node.id.startsWith(bodyPartPrefix(node.parent_id));
}

/**
 * A long body continues in child nodes named after their holder, at every level. A part's copy is named
 * after the holder's copy, so it is the same whether the part or its holder is kept first.
 */
async function keptIdentity(tx: DbPort, libraryEpoch: string,
  node: Pick<LocalNode, 'id' | 'parent_id'>): Promise<string> {
  if (!isBodyPartOf(node)) return `node-${uuidFrom(`${libraryEpoch}\n${node.id}`)}`;
  const [holder] = await tx.query<LocalNode>(`${NODE_SQL} id = ?`, [node.parent_id]);
  const holderId = await keptIdentity(tx, libraryEpoch, holder!);
  return `${bodyPartPrefix(holderId)}${node.id.slice(bodyPartPrefix(node.parent_id!).length)}`;
}

async function markKept(keep: Keep, node: LocalNode, keptId: string) {
  // A body part is listed through its holder, never on its own among the recovered content.
  await keep.tx.run('UPDATE sync_group_metadata SET value = ?, updated_at = ? WHERE key = ?',
    [JSON.stringify({ kept: keptId, ...(isBodyPartOf(node) ? { indexed: true } : {}) }), keep.now,
      `${SYNC_GROUP_MERGE_NODE_PREFIX}${node.id}`]);
}

/**
 * Parts that moved under the copy still carry names derived from the original, so the copy could not find
 * them. Their old names leave without deletion records; the group's own deletions, if any, still apply.
 */
async function renameBodyParts(keep: Keep, holderId: string, keptHolderId: string) {
  const prefix = bodyPartPrefix(holderId);
  const parts = await keep.tx.query<LocalNode>(`${NODE_SQL} parent_id = ? AND id >= ? AND id < ? ORDER BY id`,
    [keptHolderId, prefix, `${prefix}:`]);
  for (const part of parts) {
    const keptId = `${bodyPartPrefix(keptHolderId)}${part.id.slice(prefix.length)}`;
    await copyUnderIdentity(keep, part, keptId);
    await markKept(keep, { ...part, parent_id: holderId }, keptId);
    await renameBodyParts(keep, part.id, keptId);
    await discardRenamedNode(keep.tx, part.id, keep.index);
    keep.result.appliedIds.push(keptId);
  }
}

/** Removes a node that now lives under another identity, leaving no deletion record behind. */
export async function discardRenamedNode(tx: DbPort, nodeId: string, index: boolean) {
  for (const sql of RETIRE_NODE_CHILD_STATE_SQL) await tx.run(sql, [nodeId]);
  for (const target of LOCAL_NODE_CLEANUP_TARGETS) {
    const table = target.slice(0, target.indexOf(' '));
    const [present] = await tx.query('SELECT 1 FROM sqlite_master WHERE name = ?', [table]);
    if (present) await tx.run(`DELETE FROM ${target}`, [nodeId]);
  }
  for (const sql of reclaimTombstoneStatements([nodeId])) await tx.run(sql, [nodeId]);
  if (index) await enqueueAppliedNodeDeleteSearchInvalidation(tx, nodeId, new Date().toISOString());
}

/**
 * Moves everything a node holds to a copy of it under another identity: its body and pending alternative,
 * children, review and reading records, local references and its place in the lists. The original stays.
 */
export async function copyNodeToIdentity(
  tx: DbPort, nodeId: string, targetId: string,
  options: { index: boolean; sourceFingerprint?: string }
) {
  const [node] = await tx.query<LocalNode>(`${NODE_SQL} id = ?`, [nodeId]);
  if (!node) return;
  const keep: Keep = { tx, hostName: await loadLocalHostName(tx), now: new Date().toISOString(),
    index: options.index, result: { appliedIds: [], workspaceStructureChanged: false } };
  await copyUnderIdentity(keep, node, targetId,
    options.sourceFingerprint ? { import_source_fingerprint: options.sourceFingerprint } : {});
}

async function copyUnderIdentity(keep: Keep, node: LocalNode, targetId: string,
  changes: { import_source_fingerprint?: string } = {}) {
  const { tx } = keep;
  const order = await readCurrentParentOrderWithDbPort(tx, node.id);
  const parentOrder = node.parent_id ? await readCurrentParentOrderWithDbPort(tx, node.parent_id) : null;
  const versionId = await copyNode(keep, node, targetId, changes);
  await copyAlternatives(keep, node.id, targetId);
  await moveChildren(keep, node, targetId, versionId);
  await copyLearningState(keep, node.id, targetId);
  await moveMergedNodeReferences(tx, node.id, targetId, keep.hostName, keep.now);
  if (order.length) await saveParentOrder(keep, targetId, order);
  if (parentOrder?.includes(node.id)) {
    await saveParentOrder(keep, node.parent_id!, parentOrder.map((id) => id === node.id ? targetId : id));
  }
}

async function mergeEpochFor(tx: DbPort, nodeId: string, deletedAt: string) {
  const [candidate] = await tx.query<{ value: string }>('SELECT value FROM sync_group_metadata WHERE key = ?',
    [`${SYNC_GROUP_MERGE_NODE_PREFIX}${nodeId}`]);
  // A node brought out of the trash by the merge can still be permanently deleted by an older deletion.
  if (!candidate || (candidate.value && (JSON.parse(candidate.value) as { kept?: string }).kept)) return null;
  const merge = await loadActiveSyncGroupMerge(tx);
  return merge?.predates(deletedAt) ? merge.libraryEpoch : null;
}

export async function loadLocalHostName(tx: DbPort) {
  const [phone] = await tx.query("SELECT 1 AS value FROM sqlite_master WHERE type = 'table' AND name = 'companion_meta'");
  const [row] = await tx.query<{ value: string }>(phone
    ? "SELECT value FROM companion_meta WHERE key = 'host_name'"
    : "SELECT json_extract(value, '$') AS value FROM settings WHERE key = 'host_name'");
  if (!row?.value) throw new Error('sync_group_merge_host_name_missing');
  return row.value;
}

export function uuidFrom(seed: string) {
  const hex = hashText(seed);
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20, 32)].join('-');
}

/** A new version of `source` carrying `snapshot`, authored by this device. */
export function localRecord(keep: Pick<Keep, 'hostName' | 'now'>, source: NativeSyncNodeRecord, snapshot: NativeSyncNodeRecord['snapshot'],
  parentVersionId: string | null): NativeSyncNodeRecord {
  const body = source.body_text ?? source.snapshot.content ?? '';
  const content = { ...snapshot, content: body };
  delete content.text_alternatives;
  delete content.text_selection;
  const contentHash = hashText(canonicalResolutionJson({ body, snapshot: content }));
  const createdAt = parentVersionId ? keep.now : source.version_created_at ?? keep.now;
  return {
    ancestor_version_ids: parentVersionId
      ? [...new Set([parentVersionId, ...unionNodeVersionAncestors([source.ancestor_version_ids])])].sort() : [],
    body_text: body,
    content_hash: contentHash,
    host_name: keep.hostName,
    object_id: content.id,
    object_type: 'node',
    parent_version_id: parentVersionId,
    parent_version_ids: parentVersionId ? [parentVersionId] : [],
    snapshot: content,
    updated_at: createdAt,
    version_created_at: createdAt,
    version_id: createOpaqueVersionRef(hashText(`${content.id}\n${parentVersionId ?? ''}\n${contentHash}`).slice(0, 24))
  };
}

export async function writeVersion(keep: Pick<Keep, 'tx' | 'index'>, record: NativeSyncNodeRecord) {
  const applied = await applySyncNodesWithDbPort(keep.tx, [record], {
    enqueueSearchInvalidations: keep.index, includeAlreadyApplied: true, operation: 'local_mutation'
  });
  if (!applied.appliedIds.includes(record.object_id)) {
    throw new Error(`sync_group_merge_node_not_kept:${record.object_id}`);
  }
}

function currentRecord(tx: DbPort, node: LocalNode) {
  return node.sync_dirty === 1 || !node.current_version_id ? null : loadCurrentSyncNodeRecord(tx, node.id);
}

async function copyNode(keep: Keep, node: LocalNode, keptId: string,
  changes: { import_source_fingerprint?: string }) {
  const source = await currentRecord(keep.tx, node);
  if (!source) {
    // An edit not yet versioned lives only in the rows; copy them and let the local version pass cover it.
    await copyRows(keep.tx, 'nodes', 'id', node.id, keptId,
      { ...changes, current_version_id: null, sync_dirty: 1 });
    return null;
  }
  const record = localRecord(keep, source, { ...source.snapshot, ...changes, id: keptId }, null);
  await writeVersion(keep, record);
  return record.version_id;
}

/** A body still waiting for the user's choice is content; it follows the copy with its original deadline. */
async function copyAlternatives(keep: Keep, nodeId: string, keptId: string) {
  for (const row of await readTopicAlternativeRecords(keep.tx, nodeId)) {
    if (row.expires_at <= keep.now) continue;
    // An alternative identity belongs to one node, so the copy needs its own.
    await writeTopicAlternative(keep.tx, { ...row, node_id: keptId, updated_at: keep.now,
      alternative_id: `alternative#${hashText(`${keptId}\n${row.alternative_id}`).slice(0, 24)}` }, true);
  }
}

async function moveChildren(keep: Keep, node: LocalNode, keptId: string, keptVersionId: string | null) {
  const children = await keep.tx.query<LocalNode>(`${NODE_SQL} parent_id = ? ORDER BY id`, [node.id]);
  for (const child of children) {
    const anchor = keptVersionId && await isCheckedOnCurrentText(keep.tx, child.anchor_source_version_id, node)
      ? keptVersionId : child.anchor_source_version_id;
    const source = await currentRecord(keep.tx, child);
    if (source) {
      await writeVersion(keep, localRecord(keep, source,
        { ...source.snapshot, anchor_source_version_id: anchor, parent_id: keptId, updated_at: keep.now },
        source.version_id));
    } else {
      await keep.tx.run('UPDATE nodes SET parent_id = ?, anchor_source_version_id = ?, sync_dirty = 1 WHERE id = ?',
        [keptId, anchor, child.id]);
    }
    keep.result.appliedIds.push(child.id);
  }
}

/** A child's check stays behind on an earlier version while only the parent's properties change. */
async function isCheckedOnCurrentText(tx: DbPort, checkedOn: string | null, parent: LocalNode) {
  if (checkedOn === parent.current_version_id) return true;
  // The text itself may already be retired from the older version; its hash stays.
  const [match] = await tx.query(`SELECT 1 FROM node_sync_versions checked JOIN node_sync_versions current
      ON current.version_id = ? AND current.object_id = checked.object_id
    WHERE checked.version_id = ? AND json_extract(checked.snapshot_json, '$.body_blob_hash')
      = json_extract(current.snapshot_json, '$.body_blob_hash')`,
  [parent.current_version_id, checkedOn]);
  return Boolean(match);
}

async function copyRows(tx: DbPort, table: string, key: string, from: string, to: string,
  overrides: Record<string, string | number | null> = {}) {
  const columns = (await tx.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((column) => column.name);
  const values: Record<string, string | number | null> = { ...overrides, [key]: to };
  const replaced = columns.filter((column) => column in values);
  await tx.run(`INSERT INTO ${table} (${columns.join(', ')})
    SELECT ${columns.map((column) => column in values ? '?' : column).join(', ')} FROM ${table} WHERE ${key} = ?`,
  [...replaced.map((column) => values[column]!), from]);
}

/** Review and reading records have identities of their own, which the deletion also retires. */
async function copyLearningState(keep: Keep, nodeId: string, keptId: string) {
  const { tx } = keep;
  await copyRows(tx, 'node_review', 'node_id', nodeId, keptId);
  const reviews = await tx.query<{ id: string; op_id: string; voids_op_id: string | null }>(
    'SELECT id, op_id, voids_op_id FROM review_log WHERE node_id = ? ORDER BY reviewed_at, id', [nodeId]);
  const derive = (value: string) => uuidFrom(`${keptId}\n${value}`);
  for (const review of reviews) {
    await tx.run(`INSERT INTO review_log
      (id, op_id, host_name, node_id, grade, scheduler_version, reviewed_at, kind, voids_op_id)
      SELECT ?, ?, host_name, ?, grade, scheduler_version, reviewed_at, kind, ? FROM review_log WHERE id = ?`,
    [derive(review.id), derive(review.op_id), keptId,
      review.voids_op_id ? derive(review.voids_op_id) : null, review.id]);
  }
  if (reviews.length) await recomputeNodeReviewWithDb(tx, keptId);
  await copyReadingState(keep, nodeId, keptId);
}

async function copyReadingState(keep: Keep, nodeId: string, keptId: string) {
  await copyRows(keep.tx, 'node_reading', 'node_id', nodeId, keptId);
  const [reading] = await keep.tx.query<DbRow & { history_order_at: string | null; last_handled_at: string }>(
    'SELECT * FROM node_reading WHERE node_id = ?', [keptId]);
  if (!reading) return;
  await keep.tx.run(`INSERT INTO sync_object_state
      (object_type, object_id, state_seq, current_version_id, content_hash,
        last_modified_by_host_name, updated_at, deleted_at, sync_dirty)
      VALUES ('node_reading', ?, ${NEXT_SYNC_STATE_SEQ_SQL}, NULL, ?, ?, ?, NULL, 1)`,
  [keptId, computeSyncContentHash('node_reading', reading as unknown as Record<string, string | number | null>), keep.hostName,
    reading.history_order_at ?? reading.last_handled_at]);
}

function saveParentOrder(keep: Keep, parentId: string, childIds: string[]) {
  return saveLocalCurrentParentOrderWithDbPort(keep.tx,
    { parentId, childIds, now: keep.now, hostName: keep.hostName });
}
