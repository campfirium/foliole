import type { DatabaseDriver } from './driver.js';
import type { SearchIndexInvalidationRow } from './searchIndexInvalidations.js';
import { normalizeSearchPendingStates, WORKSPACE_INVALIDATION_TYPES } from './searchPendingState.js';
import { STORED_SOURCE_INVALIDATION_TYPES } from './storedSourceSearchInvalidations.js';
import { markWorkspaceSearchSourceIndexedIfSettled } from './workspaceSearchSourceState.js';

function selectPending(driver: DatabaseDriver, types: readonly string[], limit: number) {
  const rows: SearchIndexInvalidationRow[] = [];
  // One type at a time keeps each read in claim-index order, however long the other backlogs are.
  for (const type of types) {
    if (rows.length >= limit) break;
    rows.push(...driver.queryAll<SearchIndexInvalidationRow>(
      `SELECT id, invalidation_type, target_id FROM search_index_invalidations
       WHERE status = 'pending' AND invalidation_type = ? ORDER BY updated_at ASC, id ASC LIMIT ?`,
      [type, limit - rows.length]
    ));
  }
  return rows;
}

/** Workspace (node and PDF) work has its own budget, so an external backlog never delays an edit. */
export function claimSearchIndexInvalidations(driver: DatabaseDriver, limit = 500, storedLimit = limit) {
  const claimedAt = new Date().toISOString();
  normalizeSearchPendingStates(driver);
  return driver.transaction(() => {
    const candidates = [
      ...selectPending(driver, WORKSPACE_INVALIDATION_TYPES, limit),
      ...selectPending(driver, STORED_SOURCE_INVALIDATION_TYPES, storedLimit)
    ];
    if (candidates.length === 0) return [];
    const claim = driver.prepare(
      `UPDATE search_index_invalidations
       SET attempts = attempts + 1, claimed_at = ?, updated_at = ?, last_error = NULL
       WHERE id = ?`
    );
    candidates.forEach((row) => claim.run([claimedAt, claimedAt, row.id]));
    return candidates;
  });
}

/** Pending work that has not just failed, so another round can start without waiting. */
export function hasFreshSearchIndexInvalidations(driver: DatabaseDriver) {
  return Boolean(driver.queryOne(
    "SELECT 1 FROM search_index_invalidations WHERE status = 'pending' AND last_error IS NULL LIMIT 1"
  ));
}

export function completeInvalidations(driver: DatabaseDriver, ids: number[]) {
  const complete = driver.prepare(
    "DELETE FROM search_index_invalidations WHERE id = ?"
  );
  driver.transaction(() => {
    ids.forEach((id) => complete.run([id]));
    markWorkspaceSearchSourceIndexedIfSettled(driver);
  });
}

export function failInvalidations(driver: DatabaseDriver, ids: number[], error: unknown, failedAt = new Date().toISOString()) {
  const message = error instanceof Error ? error.message : String(error);
  const fail = driver.prepare(
    `UPDATE search_index_invalidations
     SET status = 'pending', updated_at = ?, last_error = ?
     WHERE id = ?`
  );
  driver.transaction(() => {
    ids.forEach((id) => fail.run([failedAt, message, id]));
  });
}

export function readSearchIndexInvalidationBacklog(driver: DatabaseDriver, scope: 'all' | 'workspace' = 'all') {
  const types = scope === 'workspace' ? WORKSPACE_INVALIDATION_TYPES : [];
  const filter = types.length ? ` AND invalidation_type IN (${types.map(() => '?').join(', ')})` : '';
  return driver.queryOne<{ failed_count: number; pending_count: number; running_count: number; total_count: number }>(
    `SELECT
       SUM(CASE WHEN last_error IS NOT NULL THEN 1 ELSE 0 END) AS failed_count,
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending_count,
       SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) AS running_count,
       COUNT(*) AS total_count
     FROM search_index_invalidations
     WHERE status IN ('pending', 'running', 'failed')${filter}`,
    [...types]
  ) ?? { failed_count: 0, pending_count: 0, running_count: 0, total_count: 0 };
}
