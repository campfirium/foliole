import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { buildNodeSyncSnapshotFromRow, computeNodeSyncVersionHashFromRow, NODE_SYNC_VERSION_SOURCE_COLUMNS,
  type NodeSyncVersionSourceRow } from '../../lib/core/database/nodeSyncVersionRow.js';

export type { NodeSyncVersionSourceRow };

export function loadNodeSyncVersionSourceFromDriver(driver: DatabaseDriver, nodeId: string) {
  return driver.queryOne<NodeSyncVersionSourceRow>(
    `SELECT ${NODE_SYNC_VERSION_SOURCE_COLUMNS}
     FROM nodes
     WHERE nodes.id = ?`,
    [nodeId]
  );
}

export function buildNodeSyncSnapshotFromDriver(
  _driver: DatabaseDriver,
  row: NodeSyncVersionSourceRow,
  nodeId: string
) {
  return buildNodeSyncSnapshotFromRow(row, nodeId);
}

export function computeNodeSyncVersionHashFromDriver(
  _driver: DatabaseDriver,
  row: NodeSyncVersionSourceRow,
  nodeId: string
) {
  return computeNodeSyncVersionHashFromRow(row, nodeId);
}
