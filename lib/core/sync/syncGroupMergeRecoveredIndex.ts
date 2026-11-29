import { buildCanonicalNodeSyncPayload } from '../database/nodeSyncPayload.js';
import { createManualVirtualNodeFilter } from '../nodes/virtualNodeFilter.js';

import type { DbPort } from './dbPort.js';
import {
  type loadActiveSyncGroupMerge, SYNC_GROUP_MERGE_DISCARDED_PREFIX, SYNC_GROUP_MERGE_NODE_PREFIX,
  SYNC_GROUP_MERGE_RECOVERED_INDEX_KEY
} from './syncGroupMerge.js';
import { loadLocalHostName, localRecord, uuidFrom, writeVersion } from './syncGroupMergeNodeKeep.js';
import { loadCurrentSyncNodeRecord } from './syncNodeGraph.js';
import type { SyncNodeRecordMetadata } from './syncNodeRecordSource.js';
import { buildResolutionRecord } from './syncNodeResolution.js';
import { ensureSyncSpecialRootNodes } from './syncSpecialRootNodes.js';

const VIRTUAL_ROOT_ID = 'special-virtual-root';

type Merge = NonNullable<Awaited<ReturnType<typeof loadActiveSyncGroupMerge>>>;
interface Recovered { memberIds: string[]; replaced: Map<string, string> }
interface MemberRow {
  [key: string]: unknown;
  anchor_link: string | null; deleted_at: string | null; id: string; kind: string; parent_id: string | null;
  virtual_filter: string | null;
}

/**
 * Collects what the merge brought back into one manual index, leaving every node where it is.
 * Returns the nodes written here.
 */
export async function collectMergeRecoveredNodes(db: DbPort, merge: Merge | undefined,
  records: readonly SyncNodeRecordMetadata[], restoredIds: readonly string[]) {
  if (!merge) return [];
  const recovered = await takeRecovered(db, [...new Set([...records.map((record) => record.object_id), ...restoredIds])]);
  return recovered.memberIds.length ? writeIndex(db, merge, recovered) : [];
}

/** Reads the merge rows of these nodes by key and marks each recovery as handled. */
async function takeRecovered(db: DbPort, nodeIds: string[]): Promise<Recovered> {
  const ids = JSON.stringify(nodeIds);
  const rows = await db.query<{ key: string; value: string }>(`SELECT key, value FROM sync_group_metadata
    WHERE key IN (SELECT '${SYNC_GROUP_MERGE_NODE_PREFIX}' || value FROM json_each(?)
      UNION ALL SELECT '${SYNC_GROUP_MERGE_DISCARDED_PREFIX}' || value FROM json_each(?))`, [ids, ids]);
  const recovered: Recovered = { memberIds: [], replaced: new Map() };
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
      recovered.memberIds.push(member);
      if (state.kept) recovered.replaced.set(original, member);
    }
    await db.run('UPDATE sync_group_metadata SET value = ?, updated_at = ? WHERE key = ?',
      [JSON.stringify({ ...state, indexed: true }), new Date().toISOString(), row.key]);
  }
  return recovered;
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

async function writeIndex(db: DbPort, merge: Merge, recovered: Recovered) {
  const author = { tx: db, index: false, hostName: await loadLocalHostName(db), now: new Date().toISOString() };
  const [marker] = await db.query<{ value: string }>('SELECT value FROM sync_group_metadata WHERE key = ?',
    [SYNC_GROUP_MERGE_RECOVERED_INDEX_KEY]);
  if (!marker) return createIndex(author, merge, [...new Set(recovered.memberIds)]);
  const [node] = await db.query<{ deleted_at: string | null; manual_child_order: string | null; sync_dirty: number }>(
    'SELECT deleted_at, manual_child_order, sync_dirty FROM nodes WHERE id = ?', [marker.value]);
  // A user who removed the index does not want it back.
  if (!node || node.deleted_at) return [];
  const listed = JSON.parse(node.manual_child_order || '[]') as string[];
  const members = JSON.stringify([...new Set([
    ...listed.map((id) => recovered.replaced.get(id) ?? id), ...recovered.memberIds])]);
  if (members === JSON.stringify(listed)) return [];
  const current = node.sync_dirty === 1 ? null : await loadCurrentSyncNodeRecord(db, marker.value);
  if (!current) {
    await db.run('UPDATE nodes SET manual_child_order = ?, updated_at = ?, sync_dirty = 1 WHERE id = ?',
      [members, author.now, marker.value]);
  } else {
    await writeVersion(author, buildResolutionRecord([current], current, '',
      { ...current.snapshot, manual_child_order: members, updated_at: author.now }));
  }
  return [marker.value];
}

async function createIndex(author: Parameters<typeof writeVersion>[0] & { hostName: string; now: string },
  merge: Merge, memberIds: string[]) {
  const id = `node-${uuidFrom(`${merge.libraryEpoch}\nrecovered-index`)}`;
  const roots = await ensureSyncSpecialRootNodes(author.tx, [{ nodeId: VIRTUAL_ROOT_ID, referencedAt: author.now }]);
  const snapshot = buildCanonicalNodeSyncPayload({
    anchorLink: null, attachments: [], content: '', createdAt: author.now, deletedAt: null, desiredRetention: null,
    enableShortTerm: null, sequentialReadingEnabled: null, shelvedAt: null,
    manualChildOrder: JSON.stringify(memberIds), hideTitleHeading: false, id, imageRegions: null,
    importContentFingerprint: null, importSourceFingerprint: null, isTitleManual: true, kind: 'folder',
    openingText: null, parentId: VIRTUAL_ROOT_ID, priority: null, reveal: null, title: merge.recoveredIndexTitle,
    updatedAt: author.now, virtualFilter: JSON.stringify(createManualVirtualNodeFilter())
  });
  await writeVersion(author, localRecord(author,
    { body_text: '', snapshot, version_created_at: author.now } as Parameters<typeof localRecord>[1], snapshot, null));
  await author.tx.run('INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)',
    [SYNC_GROUP_MERGE_RECOVERED_INDEX_KEY, id, author.now]);
  return [id, ...roots];
}
