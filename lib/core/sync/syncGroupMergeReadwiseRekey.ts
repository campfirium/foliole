import { bodyPartPrefix } from '../database/bodyPartitionIdentity.js';
import { RETIRE_NODE_CHILD_STATE_SQL } from '../database/nodeChildStateSql.js';
import { computeSyncContentHash } from '../database/syncState.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';
import { buildReadwiseUnlocatedNodeId } from '../readwise/readwiseBookUnlocated.js';
import { READWISE_REMOTE_SOURCE_KEY } from '../readwise/readwiseRemoteIdentity.js';
import {
  readwiseAnnotationNodeIdFor,
  readwiseExternalDocumentIdFor,
  readwiseSourceFingerprintFor
} from '../readwise/readwiseRemoteNodeIds.js';

import { buildCanonicalExternalDocumentPayload } from './canonicalExternalResourcePayload.js';
import type { DbPort, DbRow, DbValue } from './dbPort.js';
import { saveMergedMemberList } from './syncGroupMergeMemberList.js';
import { copyNodeToIdentity, loadLocalHostName } from './syncGroupMergeNodeKeep.js';
import {
  loadReadwiseConnectionRef,
  parseReadwiseBindings,
  readReadwiseBookChapters,
  type ReadwiseRekeyTable
} from './syncGroupMergeReadwiseTable.js';
import { SYNC_GROUP_MERGE_COMBINE_AT } from './syncGroupMergeSearchAliases.js';
import { reclaimTombstoneStatements } from './syncHistoryCollectionSql.js';
import { enqueueAppliedNodeDeleteSearchInvalidation } from './syncNodeSearchInvalidations.js';
import { LOCAL_NODE_CLEANUP_TARGETS } from './syncNodeTombstoneApply.js';
import { SYNC_OBJECT_PAYLOAD_SQL_BY_TYPE } from './syncObjectPayloadSql.js';

interface SourceRow extends DbRow {
  latest_node_id: string | null; remote_annotations_json: string; remote_document_id: string;
  remote_import_state_json: string; source_fingerprint: string;
}
type GroupSource = ReadwiseRekeyTable['sources'][number];
interface Rekey {
  tx: DbPort; from: string; to: string; hostName: string; index: boolean; renamed: Map<string, string>;
}

/**
 * Two libraries importing the same Readwise account name the same content differently. Before a merging
 * join, rename what this library alone holds to the group's names, so the ordinary merge combines them.
 * The old names never reached the group, so they leave without deletion records. Returns the old node names.
 */
export async function rekeyReadwiseBeforeMerge(
  tx: DbPort, table: ReadwiseRekeyTable, options: { index: boolean }
) {
  const from = await loadReadwiseConnectionRef(tx);
  if (!from || from === table.connectionRef) return [];
  const rows = await tx.query<SourceRow>(`SELECT source_fingerprint, latest_node_id, remote_document_id,
      remote_annotations_json, remote_import_state_json FROM import_sources
    WHERE remote_provider = 'readwise' AND remote_connection_ref = ? AND remote_document_id IS NOT NULL
    ORDER BY source_fingerprint`, [from]);
  const group = new Map(table.sources.map((source) => [source.documentId, source]));
  const rekey: Rekey = { tx, from, to: table.connectionRef, hostName: await loadLocalHostName(tx),
    index: options.index, renamed: new Map() };
  const externalIds = await loadExternalDocuments(rekey);
  // Without one shared document this may be another Readwise account, which keeps its own names.
  const shared = rows.some((row) => group.has(row.remote_document_id)) ||
    externalIds.some((item) => group.has(item.documentId));
  if (!shared) return [];
  for (const row of rows) await rekeySource(rekey, row, group.get(row.remote_document_id) ?? null);
  for (const item of externalIds) await rekeyExternalDocument(rekey, item);
  await renameListMembers(rekey);
  await adoptConnectionRef(rekey);
  return [...rekey.renamed.keys()];
}

/** Manual indexes, Dives and hand-sorted folders name their members by node. */
async function renameListMembers({ tx, renamed }: Rekey) {
  const lists = await tx.query<{ id: string; members: string; sync_dirty: number }>(
    `SELECT id, manual_child_order AS members, sync_dirty FROM nodes WHERE manual_child_order IS NOT NULL
      AND EXISTS (SELECT 1 FROM json_each(nodes.manual_child_order) member
        WHERE member.value IN (SELECT value FROM json_each(?)))`, [JSON.stringify([...renamed.keys()])]);
  for (const list of lists) {
    const members = (JSON.parse(list.members) as string[]).map((id) => renamed.get(id) ?? id);
    await saveMergedMemberList(tx, list, [...new Set(members)]);
  }
}

async function rekeySource(rekey: Rekey, row: SourceRow, group: GroupSource | null) {
  const { tx } = rekey;
  const fingerprint = group?.sourceFingerprint ??
    readwiseSourceFingerprintFor(rekey.to, row.remote_document_id);
  const [taken] = await tx.query(`SELECT 1 FROM import_sources WHERE source_fingerprint = ?
    OR (remote_provider = 'readwise' AND remote_connection_ref = ? AND remote_document_id = ?)`,
  [fingerprint, rekey.to, row.remote_document_id]);
  if (taken) return;
  const names = await planNodeNames(rekey, row, group);
  const renamed: string[] = [];
  // Parents first: a child moves under its renamed parent before it is renamed itself.
  for (const [nodeId, targetId] of await parentsFirst(tx, names)) {
    const [exists] = await tx.query('SELECT 1 FROM nodes WHERE id = ?', [targetId]);
    if (exists) continue;
    await copyNodeToIdentity(tx, nodeId, targetId, {
      index: rekey.index,
      ...(nodeId === row.latest_node_id ? { sourceFingerprint: fingerprint } : {})
    });
    await copyReadingPosition(tx, nodeId, targetId);
    renamed.push(nodeId);
  }
  for (const nodeId of renamed) {
    await discardOldNode(rekey, nodeId);
    rekey.renamed.set(nodeId, names.get(nodeId)!);
  }
  await rekeySourceRow(rekey, row, fingerprint, names, group !== null);
}

/** Old node identity to the one the group uses, or that the next import will derive. */
async function planNodeNames(rekey: Rekey, row: SourceRow, group: GroupSource | null) {
  const names = new Map<string, string>();
  const rootId = row.latest_node_id;
  if (rootId && group?.nodeId) names.set(rootId, group.nodeId);
  const overrides = new Map(group?.annotations.map((item) => [item.remoteId, item.nodeId]));
  for (const binding of parseReadwiseBindings(row.remote_annotations_json)) {
    names.set(binding.nodeId, overrides.get(binding.remoteId) ??
      readwiseAnnotationNodeIdFor(rekey.to, binding.remoteId));
  }
  names.set(buildReadwiseUnlocatedNodeId(rekey.from, row.remote_document_id),
    buildReadwiseUnlocatedNodeId(rekey.to, row.remote_document_id));
  if (rootId && group) {
    const chapters = new Map(group.chapters.map((chapter) => [chapter.path, chapter.nodeId]));
    for (const chapter of await readReadwiseBookChapters(rekey.tx, rootId)) {
      const target = chapters.get(chapter.path);
      if (target) names.set(chapter.nodeId, target);
    }
  }
  for (const [nodeId, targetId] of names) if (nodeId === targetId) names.delete(nodeId);
  await planBodyPartNames(rekey.tx, names);
  return names;
}

/** A long body continues in child nodes named after the node that holds it, at every level. */
async function planBodyPartNames(tx: DbPort, names: Map<string, string>) {
  const pending = [...names];
  for (const [nodeId, targetId] of pending) {
    const prefix = bodyPartPrefix(nodeId);
    const parts = await tx.query<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ? AND id >= ? AND id < ?',
      [nodeId, prefix, `${prefix}:`]);
    for (const part of parts) {
      const entry: [string, string] = [part.id, `${bodyPartPrefix(targetId)}${part.id.slice(prefix.length)}`];
      names.set(...entry);
      pending.push(entry);
    }
  }
}

async function parentsFirst(tx: DbPort, names: ReadonlyMap<string, string>) {
  const found: { depth: number; entry: [string, string] }[] = [];
  for (const entry of names) {
    const [row] = await tx.query<{ depth: number }>(`WITH RECURSIVE up(id, depth) AS (
        SELECT parent_id, 1 FROM nodes WHERE id = ?
        UNION ALL SELECT n.parent_id, up.depth + 1 FROM nodes n JOIN up ON n.id = up.id WHERE up.depth < 64
      ) SELECT COUNT(up.id) AS depth FROM up WHERE EXISTS (SELECT 1 FROM nodes WHERE id = ?)`,
    [entry[0], entry[0]]);
    const [exists] = await tx.query('SELECT 1 FROM nodes WHERE id = ?', [entry[0]]);
    if (exists) found.push({ depth: row?.depth ?? 0, entry });
  }
  return found.sort((left, right) => left.depth - right.depth).map((item) => item.entry);
}

async function copyReadingPosition(tx: DbPort, nodeId: string, targetId: string) {
  for (const table of ['node_reading_resume', 'node_reading_host_state', 'node_view_state', 'node_open_state']) {
    const columns = (await tx.query<{ name: string }>(`PRAGMA table_info(${table})`)).map((column) => column.name);
    if (!columns.includes('node_id')) continue;
    await tx.run(`INSERT OR IGNORE INTO ${table} (${columns.join(', ')})
      SELECT ${columns.map((column) => column === 'node_id' ? '?' : column).join(', ')}
      FROM ${table} WHERE node_id = ?`, [targetId, nodeId]);
  }
}

async function discardOldNode(rekey: Rekey, nodeId: string) {
  const { tx } = rekey;
  for (const sql of RETIRE_NODE_CHILD_STATE_SQL) await tx.run(sql, [nodeId]);
  for (const target of LOCAL_NODE_CLEANUP_TARGETS) {
    const table = target.slice(0, target.indexOf(' '));
    const [present] = await tx.query('SELECT 1 FROM sqlite_master WHERE name = ?', [table]);
    if (present) await tx.run(`DELETE FROM ${target}`, [nodeId]);
  }
  for (const sql of reclaimTombstoneStatements([nodeId])) await tx.run(sql, [nodeId]);
  if (rekey.index) await enqueueAppliedNodeDeleteSearchInvalidation(tx, nodeId, new Date().toISOString());
}

async function rekeySourceRow(
  rekey: Rekey, row: SourceRow, fingerprint: string, names: ReadonlyMap<string, string>, matched: boolean
) {
  const { tx } = rekey;
  const rename = <T extends { nodeId: string }>(item: T) => ({ ...item, nodeId: names.get(item.nodeId) ?? item.nodeId });
  const annotations = JSON.stringify(parseReadwiseBindings(row.remote_annotations_json).map(rename));
  const state = parseImportState(row.remote_import_state_json);
  if (state?.annotations) state.annotations = state.annotations.map(rename);
  const [current] = await tx.query<{ latest_node_id: string | null }>(
    'SELECT latest_node_id FROM import_sources WHERE source_fingerprint = ?', [row.source_fingerprint]);
  const columns = (await tx.query<{ name: string }>('PRAGMA table_info(import_sources)')).map((column) => column.name);
  const changed: Record<string, DbValue> = {
    source_fingerprint: fingerprint, remote_connection_ref: rekey.to,
    latest_node_id: current?.latest_node_id ?? null,
    remote_annotations_json: annotations,
    remote_import_state_json: state ? JSON.stringify(state) : row.remote_import_state_json
  };
  const replaced = columns.filter((column) => column in changed);
  // The old row leaves first: both may not claim the same node under one connection.
  await tx.run('CREATE TEMP TABLE rekeyed_source AS SELECT * FROM import_sources WHERE source_fingerprint = ?',
    [row.source_fingerprint]);
  await tx.run('DELETE FROM import_sources WHERE source_fingerprint = ?', [row.source_fingerprint]);
  await tx.run(`INSERT INTO import_sources (${columns.join(', ')})
    SELECT ${columns.map((column) => column in changed ? '?' : column).join(', ')} FROM rekeyed_source`,
  replaced.map((column) => changed[column]!));
  await tx.run('DROP TABLE rekeyed_source');
  await tx.run("DELETE FROM sync_object_state WHERE object_type = 'import_source' AND object_id IN (?, ?)",
    [row.source_fingerprint, fingerprint]);
  const [payload] = await tx.query<{ payload_json: string }>(
    SYNC_OBJECT_PAYLOAD_SQL_BY_TYPE.import_source, [fingerprint]);
  // A record the group also holds is dated at the start of time, so the group's own stays.
  await saveObjectState(rekey, 'import_source', fingerprint, JSON.parse(payload!.payload_json) as DbRow,
    matched ? SYNC_GROUP_MERGE_COMBINE_AT : new Date().toISOString());
}

/** State that cannot be read travels as it is rather than stopping the join. */
function parseImportState(json: string) {
  try {
    return JSON.parse(json || '{}') as { annotations?: { nodeId: string }[] } | null;
  } catch {
    return null;
  }
}

async function loadExternalDocuments(rekey: Rekey) {
  const rows = await rekey.tx.query<{ document_id: string; reference_json: string }>(
    `SELECT document_id, reference_json FROM external_documents WHERE reference_kind = 'readwise_remote'
     AND CASE WHEN json_valid(reference_json) THEN json_extract(reference_json, '$.connection_ref') END = ?`, [rekey.from]);
  return rows.map((row) => ({ id: row.document_id,
    documentId: (JSON.parse(row.reference_json) as { remote_document_id: string }).remote_document_id }));
}

async function rekeyExternalDocument(rekey: Rekey, item: { id: string; documentId: string }) {
  const { tx } = rekey;
  const targetId = readwiseExternalDocumentIdFor(rekey.to, item.documentId);
  const [taken] = await tx.query('SELECT 1 FROM external_documents WHERE document_id = ?', [targetId]);
  if (taken) return;
  await tx.run(`UPDATE external_documents SET document_id = ?,
      reference_json = json_set(reference_json, '$.connection_ref', ?) WHERE document_id = ?`,
  [targetId, rekey.to, item.id]);
  await tx.run("DELETE FROM sync_object_state WHERE object_type = 'external_document' AND object_id IN (?, ?)",
    [item.id, targetId]);
  const [row] = await tx.query<DbRow & Parameters<typeof buildCanonicalExternalDocumentPayload>[0] &
    { is_present: number; updated_at: string }>('SELECT * FROM external_documents WHERE document_id = ?', [targetId]);
  // A hidden entry stays local; the group's own record of the document decides whether it shows.
  if (row!.is_present !== 1) return;
  await saveObjectState(rekey, 'external_document', targetId, buildCanonicalExternalDocumentPayload(row!),
    SYNC_GROUP_MERGE_COMBINE_AT);
}

async function saveObjectState(
  rekey: Rekey, type: 'import_source' | 'external_document', objectId: string,
  payload: object, updatedAt: string
) {
  await rekey.tx.run(`INSERT INTO sync_object_state
      (object_type, object_id, state_seq, current_version_id, content_hash,
        last_modified_by_host_name, updated_at, deleted_at, sync_dirty)
      VALUES (?, ?, ${NEXT_SYNC_STATE_SEQ_SQL}, NULL, ?, ?, ?, NULL, 1)`,
  [type, objectId, computeSyncContentHash(type, payload as Record<string, string | number | null>),
    rekey.hostName, updatedAt]);
}

/** The join removes this setting for the group's to arrive; until then a failed join must still match. */
async function adoptConnectionRef(rekey: Rekey) {
  for (const [table, column] of [['settings', 'value'], ['setting_records', 'value_json']]) {
    const [present] = await rekey.tx.query('SELECT 1 FROM sqlite_master WHERE name = ?', [table!]);
    if (!present) continue;
    await rekey.tx.run(`UPDATE ${table} SET ${column} = json_set(${column}, '$.connectionRef', ?)
      WHERE key = ?`, [rekey.to, READWISE_REMOTE_SOURCE_KEY]);
  }
}
