import type { DatabaseDriver } from './driver.js';

const NODE_INVALIDATION_TYPES = "'node_workspace', 'node_pdf', 'node_subtree_path', 'node_subtree_deleted', 'node_subtree_restored'";
/** Everything the workspace (node and PDF) index owns; stored external sources keep their own index. */
export const WORKSPACE_INVALIDATION_TYPES = [
  'node_workspace', 'node_pdf', 'node_subtree_path', 'node_subtree_deleted', 'node_subtree_restored', 'attachment_pdf'
] as const;
export const WORKSPACE_INVALIDATION_TYPES_SQL = `${NODE_INVALIDATION_TYPES}, 'attachment_pdf'`;

// A new row id identifies a newer dirty generation; old readers may only retire their own id.
export const DELETE_NODE_SEARCH_PENDING_SQL = `DELETE FROM search_index_invalidations
  WHERE target_id = ? AND invalidation_type IN (${NODE_INVALIDATION_TYPES})`;
export const INSERT_NODE_SEARCH_PENDING_SQL = `INSERT INTO search_index_invalidations (
  invalidation_type, target_id, status, attempts, created_at, updated_at
) VALUES ('node_workspace', ?, 'pending', 0, ?, ?)`;

export function normalizeSearchPendingStates(driver: DatabaseDriver) {
  return driver.transaction(() => {
    driver.execute("DELETE FROM search_index_invalidations WHERE status = 'completed'");
    driver.execute(`UPDATE search_index_invalidations SET status = 'pending', claimed_at = NULL,
      invalidation_type = 'node_workspace' WHERE invalidation_type IN (${NODE_INVALIDATION_TYPES})
      AND (status != 'pending' OR invalidation_type != 'node_workspace')`);
    driver.execute(`UPDATE search_index_invalidations SET status = 'pending', claimed_at = NULL
      WHERE status IN ('running', 'failed')`);
    // Stored sources are replaced on enqueue, so a large external backlog is never regrouped here.
    return driver.execute(`DELETE FROM search_index_invalidations
      WHERE invalidation_type IN (${WORKSPACE_INVALIDATION_TYPES_SQL}) AND id NOT IN (
        SELECT MAX(id) FROM search_index_invalidations
        WHERE invalidation_type IN (${WORKSPACE_INVALIDATION_TYPES_SQL}) GROUP BY invalidation_type, target_id
      )`).changes;
  });
}

export function retireSearchPendingThrough(driver: DatabaseDriver, lastCoveredId: number) {
  driver.execute(`DELETE FROM search_index_invalidations WHERE id <= ?
    AND invalidation_type IN (${WORKSPACE_INVALIDATION_TYPES_SQL})`, [lastCoveredId]);
}
