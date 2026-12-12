import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { deleteNodesPermanentlyDeferringBodies } from '../../lib/core/database/nodeMutations.js';
import { assertFoliolePublishedDeleteAllowed } from '../foliolePublish/foliolePublishManagement.js';

import { openDatabaseConnection } from './connection.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';
import { markKeepImportItemsLocallyDeletedByNodeDeletedAt } from './keepImportItems.js';
import { removePermanentDeleteParentImages } from './nodePermanentDeleteParentImages.js';
import { flushNodeSyncVersion } from './nodeSyncVersions.js';
import { recordTimedNodeSourceDispositions } from './sourceDispositionStates.js';
import { withTransaction } from './transaction.js';

export interface PermanentDeletePlan {
  /** Parents precede their descendants; chunks are taken from the end. */
  nodeIds: string[];
}

export function preparePermanentDelete(nodeIds: string[]): PermanentDeletePlan {
  assertFoliolePublishedDeleteAllowed(nodeIds);
  return { nodeIds: orderParentsFirst(nodeIds) };
}

/** Splits the plan so every chunk only removes nodes whose selected descendants are already gone. */
export function splitPermanentDeleteChunks(plan: PermanentDeletePlan, chunkSize: number): string[][] {
  const chunks: string[][] = [];
  for (let end = plan.nodeIds.length; end > 0; end -= chunkSize) {
    chunks.push(plan.nodeIds.slice(Math.max(0, end - chunkSize), end));
  }
  return chunks;
}

export function readTrashDeleteChunk(driver: DatabaseDriver, nodeIds: string[]) {
  // Everything below a trashed node is in Trash, marked or not. Restore always brings the path back with it,
  // so a restored node has no trashed ancestor; a parent with a child outside the deletion still stays.
  return driver.queryAll<{ id: string; parent_id: string | null }>(`WITH RECURSIVE
    requested AS (
      SELECT n.id, n.parent_id, chunk.key AS batch_position
      FROM json_each(?) chunk JOIN nodes n ON n.id = chunk.value
    ),
    ancestry(id, ancestor_id) AS (
      SELECT id, id FROM requested
      UNION
      SELECT ancestry.id, n.parent_id FROM ancestry
      JOIN nodes n ON n.id = ancestry.ancestor_id WHERE n.parent_id IS NOT NULL
    ),
    candidates AS (
      SELECT * FROM requested WHERE id IN (
        SELECT ancestry.id FROM ancestry
        JOIN nodes n ON n.id = ancestry.ancestor_id WHERE n.deleted_at IS NOT NULL
      )
    ),
    blocked(id, parent_id) AS (
      SELECT candidate.id, candidate.parent_id FROM candidates candidate
      JOIN nodes child ON child.parent_id = candidate.id
      WHERE child.id NOT IN (SELECT id FROM candidates)
      UNION
      SELECT candidate.id, candidate.parent_id FROM blocked
      JOIN candidates candidate ON candidate.id = blocked.parent_id
    )
    SELECT id, parent_id FROM candidates
    WHERE id NOT IN (SELECT id FROM blocked)
    ORDER BY batch_position`, [JSON.stringify(nodeIds)]);
}

/** Removes one chunk and returns the text body hashes it released. */
export function deletePermanentDeleteChunk(nodeIds: string[]): string[] {
  const connection = openDatabaseConnection();
  const deletedAt = new Date().toISOString();
  const hostName = loadOrCreateDesktopHostName(deletedAt);
  const nodeDeletedAt = readNodeDeletedAt(nodeIds, deletedAt);
  recordTimedNodeSourceDispositions(
    nodeDeletedAt.map((row) => ({ nodeId: row.nodeId, updatedAt: row.deletedAt })),
    'hard_deleted'
  );
  markKeepImportItemsLocallyDeletedByNodeDeletedAt(nodeDeletedAt);
  withTransaction(connection.driver, () => {
    for (const nodeId of nodeIds) {
      connection.driver.execute(
        `UPDATE nodes
         SET deleted_at = ?, updated_at = ?, last_modified_by_host_name = ?, sync_dirty = 1
         WHERE id = ?`,
        [deletedAt, deletedAt, hostName, nodeId]
      );
    }
  });
  for (const nodeId of nodeIds) {
    flushNodeSyncVersion(nodeId, deletedAt);
  }
  return withTransaction(connection.driver, () => {
    removePermanentDeleteParentImages(connection.driver, nodeIds, hostName, deletedAt);
    return deleteNodesPermanentlyDeferringBodies(connection.driver, { deletedAt, nodeIds });
  });
}

function orderParentsFirst(nodeIds: string[]) {
  const selected = new Set(nodeIds);
  const parents = new Map(readParentRows(nodeIds).map((row) => [row.id, row.parent_id]));
  const depth = new Map<string, number>();
  const depthOf = (nodeId: string): number => {
    const known = depth.get(nodeId);
    if (known !== undefined) return known;
    depth.set(nodeId, 0);
    const parentId = parents.get(nodeId);
    const value = parentId && selected.has(parentId) ? depthOf(parentId) + 1 : 0;
    depth.set(nodeId, value);
    return value;
  };
  return [...nodeIds].sort((left, right) => depthOf(left) - depthOf(right));
}

function readParentRows(nodeIds: string[]) {
  if (nodeIds.length === 0) return [];
  const placeholders = nodeIds.map(() => '?').join(', ');
  return openDatabaseConnection().driver.queryAll<{ id: string; parent_id: string | null }>(
    `SELECT id, parent_id FROM nodes WHERE id IN (${placeholders})`,
    nodeIds
  );
}

function readNodeDeletedAt(nodeIds: string[], fallbackDeletedAt: string) {
  if (nodeIds.length === 0) return [];
  const placeholders = nodeIds.map(() => '?').join(', ');
  const rows = openDatabaseConnection().driver.queryAll<{ deleted_at: string | null; id: string }>(
    `SELECT id, deleted_at FROM nodes WHERE id IN (${placeholders})`,
    nodeIds
  );
  return rows.map((row) => ({ deletedAt: row.deleted_at ?? fallbackDeletedAt, nodeId: row.id }));
}
