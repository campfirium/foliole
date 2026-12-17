import {
  listRemovedKeepImportItems as listRemovedKeepImportItemsViaDriver,
  markKeepImportItemsLocallyDeletedByNodeDeletedAt as markKeepImportItemsLocallyDeletedByNodeDeletedAtViaDriver,
  markMissingKeepImportItems as markMissingKeepImportItemsViaDriver,
  readKeepImportItem as readKeepImportItemViaDriver,
  readKeepImportNodeState as readKeepImportNodeStateViaDriver,
  touchKeepImportItemsSeen as touchKeepImportItemsSeenViaDriver,
  upsertKeepImportItem as upsertKeepImportItemViaDriver,
  type KeepImportItemRow,
  type UpsertKeepImportItemInput
} from '../../lib/core/database/keepImportItems.js';
import { loadNodeBodyResolution, NodeBodyUnavailableError } from '../../lib/core/database/nodeBodyResolution.js';
import { requestSearchIndexInvalidationProcessing } from '../../lib/core/database/searchIndexInvalidationRuntime.js';
import { joinNodeFrontmatterAndBody } from '../../lib/core/markdown/leadingFrontmatter.js';

import { openDatabaseConnection } from './connection.js';

export { isKeepImportItemSeenOnlyChange } from '../../lib/core/database/keepImportItems.js';
export type { KeepImportItemRow, UpsertKeepImportItemInput };

export function readKeepImportItem(ruleId: string, sourcePath: string) {
  return readKeepImportItemViaDriver(openDatabaseConnection().driver, ruleId, sourcePath);
}

export function countPresentKeepImportItems(ruleId: string) {
  return (
    openDatabaseConnection().driver.queryOne<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM keep_import_items
       WHERE rule_id = ? AND source_state = 'present'`,
      [ruleId]
    )?.count ?? 0
  );
}

export function readKeepImportNodeState(nodeId: string) {
  return readKeepImportNodeStateViaDriver(openDatabaseConnection().driver, nodeId);
}

export function readKeepImportNodeContent(nodeId: string) {
  const driver = openDatabaseConnection().driver;
  const row = driver.queryOne<{ id: string }>(
      `SELECT n.id FROM nodes n
       WHERE n.id = ? AND n.deleted_at IS NULL`,
      [nodeId]
  );
  if (!row) return null;
  const body = loadNodeBodyResolution(driver, row.id);
  if (!body) throw new NodeBodyUnavailableError([row.id]);
  return body.content;
}

/** Body with its YAML field in front: the text the import source is compared against. */
export function readKeepImportNodeFullText(nodeId: string) {
  const body = readKeepImportNodeContent(nodeId);
  if (body === null) return null;
  const row = openDatabaseConnection().driver.queryOne<{ frontmatter: string | null }>(
    'SELECT frontmatter FROM nodes WHERE id = ?', [nodeId]
  );
  return joinNodeFrontmatterAndBody(row?.frontmatter, body);
}

export function listRemovedKeepImportItems() {
  return listRemovedKeepImportItemsViaDriver(openDatabaseConnection().driver);
}

export function markKeepImportItemsLocallyDeletedByNodeDeletedAt(nodeDeletedAt: Array<{ deletedAt: string; nodeId: string }>) {
  const driver = openDatabaseConnection().driver;
  markKeepImportItemsLocallyDeletedByNodeDeletedAtViaDriver(driver, nodeDeletedAt);
  markKeepImportItemsLocallyDeletedByImportedSource(driver, nodeDeletedAt);
  requestSearchIndexInvalidationProcessing();
}

function markKeepImportItemsLocallyDeletedByImportedSource(
  driver: ReturnType<typeof openDatabaseConnection>['driver'],
  nodeDeletedAt: Array<{ deletedAt: string; nodeId: string }>
) {
  if (nodeDeletedAt.length === 0) {
    return;
  }
  const deletedAtByNodeId = new Map(nodeDeletedAt.map((row) => [row.nodeId, row.deletedAt]));
  const placeholders = nodeDeletedAt.map(() => '?').join(', ');
  const sourceRows = driver.queryAll<{ node_id: string; source_fingerprint: string; source_name: string }>(
    `SELECT DISTINCT node_id, source_fingerprint, source_name
     FROM import_runs
     WHERE node_id IN (${placeholders})`,
    nodeDeletedAt.map((row) => row.nodeId)
  );
  for (const row of sourceRows) {
    driver.execute(
      `UPDATE keep_import_items
       SET local_node_state = 'locally_deleted',
           last_status = 'blocked_deleted',
           deleted_at = COALESCE(deleted_at, ?)
       WHERE source_state = 'present'
         AND source_path = ?`,
      [deletedAtByNodeId.get(row.node_id) ?? new Date().toISOString(), row.source_name]
    );
  }
}

export function touchKeepImportItemsSeen(ruleId: string, sourcePaths: string[], seenAt: string) {
  // `last_seen_at` is not a search source column, so no index processing is requested.
  touchKeepImportItemsSeenViaDriver(openDatabaseConnection().driver, ruleId, sourcePaths, seenAt);
}

export function markMissingKeepImportItems(ruleId: string, presentSourcePaths: string[]) {
  const result = markMissingKeepImportItemsViaDriver(openDatabaseConnection().driver, ruleId, presentSourcePaths);
  requestSearchIndexInvalidationProcessing();
  return result;
}

export function upsertKeepImportItem(input: UpsertKeepImportItemInput) {
  const result = upsertKeepImportItemViaDriver(openDatabaseConnection().driver, input);
  requestSearchIndexInvalidationProcessing();
  return result;
}
