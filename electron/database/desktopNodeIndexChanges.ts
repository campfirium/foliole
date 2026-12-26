import type { Database } from 'better-sqlite3';

import { parseStoredAnchorLink } from '../../lib/core/database/anchorLinkCodec.js';
import { effectiveAnchorLinkSql } from '../../lib/core/database/effectiveAnchorSql.js';
import type { PriorityIndexNode } from '../../lib/core/nodes/workspaceNodePriorityState.js';

const NODE_COLUMNS = ['id', 'title', 'parent_id', 'priority', 'enforce_priority', 'created_at', 'deleted_at', 'kind', 'shelved_at',
  'body_blob_hash', 'content', 'reveal', 'anchor_link', 'anchor_resolution_status'];

// TEMP writes roll back with the originating statement/savepoint/outer transaction.
export function installDesktopNodeIndexChanges(sqlite: Database) {
  sqlite.exec(`CREATE TEMP TABLE IF NOT EXISTS desktop_node_index_changes (id TEXT PRIMARY KEY);
    CREATE TEMP TABLE IF NOT EXISTS desktop_node_index_order_dirty (id INTEGER PRIMARY KEY);`);
  for (const event of ['INSERT', 'DELETE', 'UPDATE'] as const) {
    const row = event === 'DELETE' ? 'OLD' : 'NEW';
    const update = event === 'UPDATE' ? ` OF ${NODE_COLUMNS.join(',')}` : '';
    sqlite.exec(`CREATE TEMP TRIGGER IF NOT EXISTS desktop_node_index_${event.toLowerCase()}
      AFTER ${event}${update} ON main.nodes BEGIN
        INSERT INTO desktop_node_index_changes VALUES (${row}.id) ON CONFLICT(id) DO NOTHING;
        ${event === 'UPDATE' ? 'INSERT INTO desktop_node_index_changes VALUES (OLD.id) ON CONFLICT(id) DO NOTHING;' : ''}
      END`);
    const orderChanged = event === 'UPDATE' ? `WHEN OLD.parent_id IS NOT NEW.parent_id
      OR OLD.author_id IS NOT NEW.author_id OR OLD.counter IS NOT NEW.counter
      OR OLD.child_ids_json IS NOT NEW.child_ids_json` : '';
    sqlite.exec(`CREATE TEMP TRIGGER IF NOT EXISTS desktop_node_index_order_${event.toLowerCase()}
      AFTER ${event} ON main.parent_order_sources ${orderChanged} BEGIN
        INSERT INTO desktop_node_index_order_dirty VALUES (1) ON CONFLICT(id) DO NOTHING;
      END`);
  }
}

export function desktopNodeIndexHasChanges(sqlite: Database) {
  return Boolean(sqlite.prepare(`SELECT 1 FROM temp.desktop_node_index_changes
    UNION ALL SELECT 1 FROM temp.desktop_node_index_order_dirty LIMIT 1`).get());
}

export function clearDesktopNodeIndexChanges(sqlite: Database) {
  sqlite.exec('DELETE FROM temp.desktop_node_index_changes; DELETE FROM temp.desktop_node_index_order_dirty');
}

interface NodeRow {
  id: string; title: string; parent_id: string | null; priority: number | null; enforce_priority: number | null; created_at: string;
  deleted_at: string | null; kind: string; shelved_at: string | null;
  has_content: number; has_reveal: number; anchor_link: string | null;
}

export function readDesktopIndexNodes(sqlite: Database, ids?: readonly string[]): PriorityIndexNode[] {
  const rows = sqlite.prepare(`SELECT id, title, parent_id, priority, enforce_priority, created_at, deleted_at, kind, shelved_at,
    CASE WHEN body_blob_hash IS NOT NULL OR LENGTH(TRIM(content)) > 0 THEN 1 ELSE 0 END AS has_content,
    CASE WHEN reveal IS NOT NULL THEN 1 ELSE 0 END AS has_reveal,
    ${effectiveAnchorLinkSql('')}
    FROM nodes${ids ? ' WHERE id IN (SELECT value FROM json_each(?))' : ''}`)
    .all(...(ids ? [JSON.stringify(ids)] : [])) as NodeRow[];
  return rows.map(row => ({ id: row.id, title: row.title, parentNodeId: row.parent_id, priority: row.priority, enforcePriority: row.enforce_priority === 1,
    createdAt: row.created_at, deletedAt: row.deleted_at, kind: row.kind, shelvedAt: row.shelved_at,
    hasContent: row.has_content === 1, hasReveal: row.has_reveal === 1,
    anchorKind: parseStoredAnchorLink(row.anchor_link)?.kind ?? null }));
}
