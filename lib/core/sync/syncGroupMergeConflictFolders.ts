import { buildCanonicalNodeSyncPayload } from '../database/nodeSyncPayload.js';
import { createManualVirtualNodeFilter } from '../nodes/virtualNodeFilter.js';

import type { DbPort } from './dbPort.js';
import { type loadActiveSyncGroupMerge, SYNC_GROUP_MERGE_INDEX_PREFIX } from './syncGroupMerge.js';
import { loadLocalHostName, localRecord, uuidFrom, writeVersion } from './syncGroupMergeNodeKeep.js';
import type { Recovered } from './syncGroupMergeRecoveredIndex.js';
import { loadCurrentSyncNodeRecord } from './syncNodeGraph.js';
import { buildResolutionRecord } from './syncNodeResolution.js';
import { ensureSyncSpecialRootNodes } from './syncSpecialRootNodes.js';

const VIRTUAL_ROOT_ID = 'special-virtual-root';
const REASONS = ['kept', 'discarded', 'restored'] as const;
export type MergeConflictReason = typeof REASONS[number];

type Merge = NonNullable<Awaited<ReturnType<typeof loadActiveSyncGroupMerge>>>;
type Author = Parameters<typeof writeVersion>[0] & { hostName: string; now: string };
interface Folder { id: string; open: boolean; listed: string[]; row?: FolderRow | undefined }
interface FolderRow {
  [key: string]: unknown;
  deleted_at: string | null; manual_child_order: string | null; sync_dirty: number;
}

/**
 * Files recovered content into one folder holding an index per reason, creating only what has members.
 * A folder or index the user removed stays removed. Returns the nodes written here.
 */
export async function fileMergeConflicts(db: DbPort, merge: Merge, recovered: Recovered) {
  const author = { tx: db, index: false, hostName: await loadLocalHostName(db), now: new Date().toISOString() };
  const root = await loadFolder(db, merge, 'root');
  if (!root.open) return [];
  const indexes = new Map<MergeConflictReason, Folder>();
  for (const reason of REASONS) indexes.set(reason, await loadFolder(db, merge, reason));
  const written: string[] = [];
  for (const reason of REASONS) {
    const index = indexes.get(reason)!;
    if (!index.open) continue;
    const members = nextMembers(index.listed, reason, recovered, indexes);
    if (!index.row) {
      if (!members.length) continue;
      if (!root.row) written.push(...await createRoot(author, merge, root));
      written.push(await createFolder(author, index.id, root.id, merge.conflictTitles[reason], members));
      await saveMarker(author, reason, index.id);
    } else if (JSON.stringify(members) !== JSON.stringify(index.listed)) {
      await saveMembers(author, index, members);
      written.push(index.id);
    }
  }
  return written;
}

async function loadFolder(db: DbPort, merge: Merge, key: 'root' | MergeConflictReason): Promise<Folder> {
  const [marker] = await db.query<{ value: string }>('SELECT value FROM sync_group_metadata WHERE key = ?',
    [`${SYNC_GROUP_MERGE_INDEX_PREFIX}${key}`]);
  const seed = key === 'root' ? 'merge-conflicts' : `merge-conflicts\n${key}`;
  if (!marker) return { id: `node-${uuidFrom(`${merge.libraryEpoch}\n${seed}`)}`, open: true, listed: [] };
  const [row] = await db.query<FolderRow>(
    'SELECT deleted_at, manual_child_order, sync_dirty FROM nodes WHERE id = ?', [marker.value]);
  return { id: marker.value, open: Boolean(row && !row.deleted_at), row,
    listed: JSON.parse(row?.manual_child_order || '[]') as string[] };
}

/** Replaces renumbered originals, drops members now filed elsewhere and adds the new ones of this reason. */
function nextMembers(listed: string[], reason: MergeConflictReason, recovered: Recovered,
  indexes: Map<MergeConflictReason, Folder>) {
  const elsewhere = (id: string) => {
    const target = recovered.members.get(id);
    return target !== undefined && target !== reason && indexes.get(target)!.open;
  };
  const added = [...recovered.members].filter(([, target]) => target === reason).map(([id]) => id);
  return [...new Set([...listed.map((id) => recovered.replaced.get(id) ?? id), ...added])]
    .filter((id) => !elsewhere(id));
}

/** The date tells this folder apart from one an earlier merge left under the same name. */
async function createRoot(author: Author, merge: Merge, root: Folder) {
  const roots = await ensureSyncSpecialRootNodes(author.tx, [{ nodeId: VIRTUAL_ROOT_ID, referencedAt: author.now }]);
  const [same] = await author.tx.query<{ id: string }>(
    'SELECT id FROM nodes WHERE parent_id = ? AND title = ? AND deleted_at IS NULL AND id <> ? LIMIT 1',
    [VIRTUAL_ROOT_ID, merge.conflictTitles.root, root.id]);
  const title = same ? `${merge.conflictTitles.root} (${localDate(merge.committedAt)})` : merge.conflictTitles.root;
  await createFolder(author, root.id, VIRTUAL_ROOT_ID, title, null);
  await saveMarker(author, 'root', root.id);
  root.row = { deleted_at: null, manual_child_order: null, sync_dirty: 0 };
  return [root.id, ...roots];
}

function localDate(at: string) {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

async function saveMarker(author: Author, key: 'root' | MergeConflictReason, nodeId: string) {
  await author.tx.run('INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)',
    [`${SYNC_GROUP_MERGE_INDEX_PREFIX}${key}`, nodeId, author.now]);
}

async function saveMembers(author: Author, index: Folder, members: string[]) {
  const order = JSON.stringify(members);
  const current = index.row!.sync_dirty === 1 ? null : await loadCurrentSyncNodeRecord(author.tx, index.id);
  if (!current) {
    await author.tx.run('UPDATE nodes SET manual_child_order = ?, updated_at = ?, sync_dirty = 1 WHERE id = ?',
      [order, author.now, index.id]);
  } else {
    await writeVersion(author, buildResolutionRecord([current], current, '',
      { ...current.snapshot, manual_child_order: order, updated_at: author.now }));
  }
}

/** With members the folder is a manual index; without, a plain folder that holds the indexes. */
async function createFolder(author: Author, id: string, parentId: string, title: string, members: string[] | null) {
  const snapshot = buildCanonicalNodeSyncPayload({
    anchorLink: null, attachments: [], content: '', createdAt: author.now, deletedAt: null, desiredRetention: null,
    enableShortTerm: null, sequentialReadingEnabled: null, shelvedAt: null,
    manualChildOrder: members && JSON.stringify(members), hideTitleHeading: false, id, imageRegions: null,
    importContentFingerprint: null, importSourceFingerprint: null, isTitleManual: true, kind: 'folder',
    openingText: null, parentId, priority: null, reveal: null, title, updatedAt: author.now,
    virtualFilter: members && JSON.stringify(createManualVirtualNodeFilter())
  });
  await writeVersion(author, localRecord(author,
    { body_text: '', snapshot, version_created_at: author.now } as Parameters<typeof localRecord>[1], snapshot, null));
  return id;
}
