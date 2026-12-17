import type { DatabaseRow } from '../../lib/core/database/driver.js';
import { projectNodeResourceLinks } from '../../lib/core/database/nodeResourceReferences.js';
import { readTopicTextSnapshot } from '../../lib/core/sync/topicTextBodies.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { openDatabaseConnection } from './connection.js';
import { loadSyncNodeTombstoneVersionsSince } from './syncNodeTombstones.js';

interface SyncNodeRow extends DatabaseRow {
  anchor_link: string | null;
  body_blob_hash: string | null;
  body_text: string | null;
  content: string;
  content_hash: string | null;
  created_at: string;
  current_version_id: string | null;
  deleted_at: string | null;
  desired_retention: number | null;
  enable_short_term: number | null;
  host_name: string | null;
  shelved_at: string | null;
  manual_child_order: string | null;
  hide_title_heading: number;
  id: string;
  image_regions: string | null;
  image_sources: string | null;
  resource_references: string;
  is_title_manual: number;
  kind: string;
  opening_text: string | null;
  parent_id: string | null;
  parent_version_id: string | null;
  priority: number | null;
  reveal: string | null;
  sequential_reading_enabled: number | null;
  enforce_priority: number | null;
  frontmatter: string | null;
  snapshot_json: string | null;
  title: string;
  updated_at: string;
  version_created_at: string | null;
  version_id: string | null;
  virtual_filter: string | null;
}

interface NodeSyncVersionParentRow extends DatabaseRow {
  parent_version_id: string | null;
}

function listDirectParentVersionIds(versionId: string | null, fallbackParentId: string | null = null) {
  if (!versionId) return fallbackParentId ? [fallbackParentId] : [];
  const rows = openDatabaseConnection().driver.queryAll<NodeSyncVersionParentRow>(
    `SELECT parent_version_id FROM node_sync_version_parents
     WHERE version_id = ? ORDER BY ordinal ASC`,
    [versionId]
  );
  const parentIds = rows
    .map((row) => row.parent_version_id)
    .filter((value): value is string => typeof value === 'string' && value.length > 0);
  if (parentIds.length > 0) return parentIds;
  const legacyParent = openDatabaseConnection().driver.queryOne<NodeSyncVersionParentRow>(
    'SELECT parent_version_id FROM node_sync_versions WHERE version_id = ?',
    [versionId]
  )?.parent_version_id;
  const parentId = legacyParent ?? fallbackParentId;
  return parentId ? [parentId] : [];
}

function listAncestorVersionIds(versionId: string | null, parentVersionId: string | null = null) {
  if (!versionId) return parentVersionId ? [parentVersionId] : [];
  const ancestors: string[] = [];
  const seen = new Set<string>();
  const pending = [...listDirectParentVersionIds(versionId, parentVersionId)];
  while (pending.length > 0) {
    const cursor = pending.shift()!;
    if (seen.has(cursor)) continue;
    seen.add(cursor);
    ancestors.push(cursor);
    pending.push(...listDirectParentVersionIds(cursor));
  }
  return ancestors;
}

function fallbackSnapshot(row: SyncNodeRow): NativeSyncNodeRecord['snapshot'] {
  return {
    anchor_link: row.anchor_link,
    attachments: projectNodeResourceLinks(row.resource_references),
    body_blob_hash: row.body_blob_hash,
    content: row.content,
    created_at: row.created_at,
    deleted_at: row.deleted_at,
    desired_retention: row.desired_retention,
    enable_short_term: row.enable_short_term === null ? null : row.enable_short_term === 1,
    shelved_at: row.shelved_at,
    manual_child_order: row.manual_child_order,
    hide_title_heading: row.hide_title_heading === 1,
    id: row.id,
    image_regions: row.image_regions,
    image_sources: row.image_sources,
    resource_references: row.resource_references,
    is_title_manual: row.is_title_manual === 1,
    kind: row.kind,
    opening_text: row.opening_text,
    parent_id: row.parent_id,
    priority: row.priority,
    reveal: row.reveal,
    sequential_reading_enabled: row.sequential_reading_enabled === null ? null : row.sequential_reading_enabled === 1,
    ...(row.kind === 'folder' && row.enforce_priority === 1 ? { enforce_priority: true as const } : {}),
    ...(row.frontmatter ? { frontmatter: row.frontmatter } : {}),
    title: row.title,
    updated_at: row.updated_at,
    virtual_filter: row.virtual_filter
  };
}

function parseSnapshot(row: SyncNodeRow): NativeSyncNodeRecord['snapshot'] {
  if (!row.snapshot_json) {
    return fallbackSnapshot(row);
  }
  try {
    return JSON.parse(row.snapshot_json) as NativeSyncNodeRecord['snapshot'];
  } catch {
    return fallbackSnapshot(row);
  }
}

function toNativeSyncNodeRecord(row: SyncNodeRow): NativeSyncNodeRecord {
  const { snapshot, bodies } = row.snapshot_json ? readTopicTextSnapshot(row.snapshot_json) :
    { snapshot: parseSnapshot(row), bodies: [] };
  return {
    ...(snapshot.text_alternatives?.length ? {
      alternative_bodies: bodies
    } : {}),
    ancestor_version_ids: listAncestorVersionIds(row.version_id, row.parent_version_id),
    body_text: row.body_text ?? snapshot.content ?? '',
    content_hash: row.content_hash,
    host_name: row.host_name,
    object_id: snapshot.id,
    object_type: 'node',
    parent_version_id: row.parent_version_id,
    parent_version_ids: listDirectParentVersionIds(row.version_id, row.parent_version_id),
    snapshot,
    updated_at: snapshot.updated_at,
    version_created_at: row.version_created_at,
    version_id: row.version_id
  };
}

const SYNC_NODE_SELECT_COLUMNS = `
  n.id,
  n.parent_id,
  n.kind,
  n.priority,
  n.desired_retention,
  n.enable_short_term,
  n.sequential_reading_enabled,
  n.enforce_priority,
  n.frontmatter,
  n.shelved_at,
  n.manual_child_order,
  n.title,
  n.is_title_manual,
  n.hide_title_heading,
  n.content,
  n.body_blob_hash,
  n.opening_text,
  n.virtual_filter,
  n.reveal,
  n.anchor_link,
  n.image_regions,
  n.image_sources,
  n.resource_references,
  n.current_version_id,
  n.created_at,
  n.updated_at,
  n.deleted_at,
  v.version_id,
  v.host_name,
  v.created_at AS version_created_at,
  v.parent_version_id,
  v.content_hash,
  v.body_text,
  v.snapshot_json`;

function normalizeLimit(limit: number) {
  return Math.max(1, Math.min(1000, Math.trunc(limit)));
}

function compareSyncNodeRecords(left: NativeSyncNodeRecord, right: NativeSyncNodeRecord) {
  const created = (left.version_created_at ?? '').localeCompare(right.version_created_at ?? '');
  return created === 0 ? (left.version_id ?? '').localeCompare(right.version_id ?? '') : created;
}

export function loadSyncNodes(objectIds: string[]) {
  if (objectIds.length === 0) {
    return [];
  }
  const placeholders = objectIds.map(() => '?').join(', ');
  const rows = openDatabaseConnection().driver.queryAll<SyncNodeRow>(
    `SELECT
       ${SYNC_NODE_SELECT_COLUMNS}
     FROM nodes n
     LEFT JOIN node_sync_versions v
       ON v.version_id = n.current_version_id
     WHERE n.id IN (${placeholders})
     ORDER BY n.updated_at ASC, n.id ASC`,
    objectIds
  );

  return rows.map((row) => toNativeSyncNodeRecord(row));
}

export function loadSyncNodeVersionsSince(cursor: { createdAt: string; versionId: string } | null, limit = 500) {
  const limitValue = normalizeLimit(limit);
  const driver = openDatabaseConnection().driver;
  const rows = driver.queryAll<SyncNodeRow>(
    `SELECT
       ${SYNC_NODE_SELECT_COLUMNS}
     FROM nodes n
     INNER JOIN node_sync_versions v
       ON v.object_id = n.id
     WHERE ${cursor ? '(v.created_at > ? OR (v.created_at = ? AND v.version_id > ?))' : '1 = 1'}
       AND (v.body_text IS NOT NULL OR json_type(v.snapshot_json, '$.content') = 'text'
         OR json_type(v.snapshot_json, '$.content') IS NULL)
     ORDER BY v.created_at ASC, v.version_id ASC
     LIMIT ?`,
    cursor
      ? [cursor.createdAt, cursor.createdAt, cursor.versionId, limitValue]
      : [limitValue]
  );
  const tombstoneRecords = loadSyncNodeTombstoneVersionsSince(cursor, limitValue);

  return [...rows.map((row) => toNativeSyncNodeRecord(row)), ...tombstoneRecords]
    .sort(compareSyncNodeRecords)
    .slice(0, limitValue)
}
