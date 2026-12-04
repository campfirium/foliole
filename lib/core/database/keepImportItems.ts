import type { DatabaseDriver } from './driver.js';

export type KeepImportItemStatus = 'blocked_deleted' | 'degraded' | 'discovered' | 'duplicate' | 'failed' | 'imported';
export type KeepImportSourceState = 'missing' | 'present';
export type KeepImportLocalNodeState = 'active' | 'locally_deleted' | 'not_imported';

export interface KeepImportItemRow {
  [column: string]: unknown;
  deleted_at: string | null;
  first_seen_at: string;
  has_source_update: number;
  highlight_source_mtime_ms: number | null;
  highlight_source_size_bytes: number | null;
  local_node_state: KeepImportLocalNodeState;
  last_imported_at: string | null;
  last_node_id: string | null;
  last_seen_at: string;
  last_status: KeepImportItemStatus;
  rule_id: string;
  source_mtime_ms: number;
  source_path: string;
  source_size_bytes: number;
  source_state: KeepImportSourceState;
}

export interface UpsertKeepImportItemInput {
  deletedAt?: string | null;
  firstSeenAt?: string;
  hasSourceUpdate: boolean;
  highlightSourceMtimeMs?: number | null;
  highlightSourceSizeBytes?: number | null;
  localNodeState?: KeepImportLocalNodeState;
  lastImportedAt: string | null;
  lastNodeId: string | null;
  lastSeenAt: string;
  lastStatus: KeepImportItemStatus;
  ruleId: string;
  sourceMtimeMs: number;
  sourcePath: string;
  sourceSizeBytes: number;
  sourceState?: KeepImportSourceState;
}

interface KeepImportNodeStateRow {
  [column: string]: unknown;
  deleted_at: string | null;
  id: string;
}

export function readKeepImportItem(driver: DatabaseDriver, ruleId: string, sourcePath: string) {
  return (
    driver.queryOne<KeepImportItemRow>(
      `SELECT rule_id, source_path, source_mtime_ms, source_size_bytes,
              highlight_source_mtime_ms, highlight_source_size_bytes, source_state, local_node_state,
              has_source_update, last_node_id,
              last_status, first_seen_at, last_seen_at, deleted_at, last_imported_at
       FROM keep_import_items
       WHERE rule_id = ? AND source_path = ?`,
      [ruleId, sourcePath]
    ) ?? null
  );
}

export function readKeepImportNodeState(driver: DatabaseDriver, nodeId: string) {
  return (
    driver.queryOne<KeepImportNodeStateRow>(
      `SELECT id, deleted_at
       FROM nodes
       WHERE id = ?`,
      [nodeId]
    ) ?? null
  );
}

export function listPresentKeepImportItems(driver: DatabaseDriver) {
  return driver.queryAll<KeepImportItemRow>(
    `SELECT rule_id, source_path, source_mtime_ms, source_size_bytes,
            highlight_source_mtime_ms, highlight_source_size_bytes, source_state, local_node_state,
            has_source_update, last_node_id,
            last_status, first_seen_at, last_seen_at, deleted_at, last_imported_at
     FROM keep_import_items
     WHERE source_state = 'present'
     ORDER BY last_seen_at DESC, source_path ASC`
  );
}

export function listRemovedKeepImportItems(driver: DatabaseDriver) {
  return driver.queryAll<KeepImportItemRow>(
    `SELECT rule_id, source_path, source_mtime_ms, source_size_bytes,
            highlight_source_mtime_ms, highlight_source_size_bytes, source_state, local_node_state,
            has_source_update, last_node_id,
            last_status, first_seen_at, last_seen_at, deleted_at, last_imported_at
     FROM keep_import_items
     WHERE source_state = 'present'
       AND local_node_state = 'locally_deleted'
       AND last_status = 'blocked_deleted'
     ORDER BY deleted_at DESC, source_path ASC`
  );
}

export function markKeepImportItemsLocallyDeletedByNodeDeletedAt(
  driver: DatabaseDriver,
  nodeDeletedAt: Array<{ deletedAt: string; nodeId: string }>
) {
  if (nodeDeletedAt.length === 0) {
    return;
  }
  const statement = driver.prepare(
    `UPDATE keep_import_items
     SET local_node_state = 'locally_deleted',
         last_status = 'blocked_deleted',
         deleted_at = ?
     WHERE source_state = 'present'
       AND last_node_id = ?`
  );
  for (const row of nodeDeletedAt) {
    statement.run([row.deletedAt, row.nodeId]);
  }
}

export function touchKeepImportItemsSeen(
  driver: DatabaseDriver,
  ruleId: string,
  sourcePaths: string[],
  seenAt: string
) {
  if (sourcePaths.length === 0) {
    return;
  }
  driver.execute(
    `UPDATE keep_import_items
     SET last_seen_at = ?
     WHERE rule_id = ? AND source_path IN (SELECT value FROM json_each(?))`,
    [seenAt, ruleId, JSON.stringify(sourcePaths)]
  );
}

/** True when upserting `input` over `existing` would change nothing but `last_seen_at`. */
export function isKeepImportItemSeenOnlyChange(existing: KeepImportItemRow, input: UpsertKeepImportItemInput) {
  // The upsert keeps or backfills `deleted_at` for deleted rows and clears it for all others.
  const locallyDeleted = input.localNodeState === 'locally_deleted';
  return existing.source_mtime_ms === input.sourceMtimeMs &&
    existing.source_size_bytes === input.sourceSizeBytes &&
    existing.highlight_source_mtime_ms === (input.highlightSourceMtimeMs ?? null) &&
    existing.highlight_source_size_bytes === (input.highlightSourceSizeBytes ?? null) &&
    existing.source_state === (input.sourceState ?? 'present') &&
    existing.local_node_state === input.localNodeState &&
    existing.has_source_update === (input.hasSourceUpdate ? 1 : 0) &&
    existing.last_node_id === input.lastNodeId &&
    existing.last_status === input.lastStatus &&
    existing.last_imported_at === input.lastImportedAt &&
    locallyDeleted === (existing.deleted_at !== null);
}

export function markMissingKeepImportItems(driver: DatabaseDriver, ruleId: string, presentSourcePaths: string[]) {
  // One JSON parameter: a placeholder per file exceeds SQLite's bound-variable limit.
  driver.execute(
    `UPDATE keep_import_items
     SET source_state = 'missing'
     WHERE rule_id = ? AND source_state <> 'missing'
       AND source_path NOT IN (SELECT value FROM json_each(?))`,
    [ruleId, JSON.stringify(presentSourcePaths)]
  );
}

export function upsertKeepImportItem(driver: DatabaseDriver, input: UpsertKeepImportItemInput) {
  driver.execute(
    `INSERT INTO keep_import_items (
       rule_id, source_path, source_mtime_ms, source_size_bytes,
       highlight_source_mtime_ms, highlight_source_size_bytes, source_state, local_node_state,
       has_source_update, last_node_id,
       last_status, first_seen_at, last_seen_at, deleted_at, last_imported_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(rule_id, source_path) DO UPDATE SET
       source_mtime_ms = excluded.source_mtime_ms,
       source_size_bytes = excluded.source_size_bytes,
       highlight_source_mtime_ms = excluded.highlight_source_mtime_ms,
       highlight_source_size_bytes = excluded.highlight_source_size_bytes,
       source_state = excluded.source_state,
       local_node_state = excluded.local_node_state,
       has_source_update = excluded.has_source_update,
       last_node_id = excluded.last_node_id,
       last_status = excluded.last_status,
       first_seen_at = COALESCE(keep_import_items.first_seen_at, excluded.first_seen_at),
       last_seen_at = excluded.last_seen_at,
       deleted_at = CASE
         WHEN excluded.local_node_state = 'locally_deleted'
         THEN COALESCE(keep_import_items.deleted_at, excluded.deleted_at, keep_import_items.last_seen_at)
         ELSE NULL
       END,
       last_imported_at = excluded.last_imported_at`,
    [
      input.ruleId,
      input.sourcePath,
      input.sourceMtimeMs,
      input.sourceSizeBytes,
      input.highlightSourceMtimeMs ?? null,
      input.highlightSourceSizeBytes ?? null,
      input.sourceState ?? 'present',
      input.localNodeState ?? (input.lastNodeId ? 'active' : 'not_imported'),
      input.hasSourceUpdate ? 1 : 0,
      input.lastNodeId,
      input.lastStatus,
      input.firstSeenAt ?? input.lastSeenAt,
      input.lastSeenAt,
      input.deletedAt ?? null,
      input.lastImportedAt
    ]
  );
}
