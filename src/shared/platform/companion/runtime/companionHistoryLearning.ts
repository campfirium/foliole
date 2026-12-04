import { loadCompanionWorkspaceNodesFromDb } from '../../../../../lib/core/database/companionWorkspaceNodeRead';
import { CURRENT_READING_ORDERS_SQL, currentReadingOrder, nextReadingOrderAt, nextReadingOrderAtWithDb,
  type CurrentReadingOrderRow, type ReadingProfileColumns } from '../../../../../lib/core/review/readingHistoryOrder';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { writeDbStatements, type DbStatement } from '../../../../../lib/core/sync/dbStatements';
import { nodeReadingWriteStatements } from '../../../../../lib/core/sync/syncObjectLearningPayloadExecutor';
import { isSameReadingProfile } from '../../../../store/workspaceActionHistoryReading';
import type { WorkspaceRelatedReading } from '../../../../store/workspaceNodeMetadataHistory';
import { toReadingPayload } from '../../companionSyncStateWriters';

import { companionMutationStatement, iosCompanionContentHash, iosCompanionHostName } from './iosCompanionMutationState';

/** Restores or applies reading changes, reading and writing each run of distinct nodes as one batch. */
export async function writeCompanionHistoryReadings(db: DbPort, changes: WorkspaceRelatedReading[], mode: 'undo' | 'redo') {
  if (!changes.length) return;
  const host = await iosCompanionHostName(db);
  let batch: WorkspaceRelatedReading[] = [];
  const ids = new Set<string>();
  for (const change of changes) {
    // A second change to a node starts from what the first one stored.
    if (ids.has(change.nodeId)) {
      await writeReadingBatch(db, batch, mode, host);
      batch = [];
      ids.clear();
    }
    batch.push(change);
    ids.add(change.nodeId);
  }
  await writeReadingBatch(db, batch, mode, host);
}

async function writeReadingBatch(db: DbPort, changes: WorkspaceRelatedReading[], mode: 'undo' | 'redo', host: string) {
  const ids = changes.map(change => change.nodeId);
  const nodes = await loadCompanionWorkspaceNodesFromDb(db, ids, host);
  const orders = new Map((await db.query<CurrentReadingOrderRow>(CURRENT_READING_ORDERS_SQL, [JSON.stringify(ids)]))
    .map(row => [row.node_id, row]));
  const statements: DbStatement[] = [];
  for (const change of changes) {
    const node = nodes.get(change.nodeId);
    const expected = mode === 'undo' ? change.afterReading : change.beforeReading;
    if (!node || !isSameReadingProfile(node.reading, expected)) throw new Error('workspace_history_reading_changed');
    const target = mode === 'undo' ? change.beforeReading : change.afterReading;
    const current = currentReadingOrder(orders.get(change.nodeId));
    const now = new Date().toISOString();
    if (!target) {
      statements.push(...await clearingStatements('node_reading', change.nodeId,
        nextReadingOrderAt({ current, next: null, now }), host));
      continue;
    }
    // Undo and redo, and the actions recorded for them, are deliberate acts even when they keep the handled time.
    const input: Record<string, unknown> = JSON.parse(JSON.stringify(toReadingPayload(target)));
    const orderAt = nextReadingOrderAt({ current, now, restore: true,
      next: { lastHandledAt: String(input.last_handled_at ?? ''), profile: input as unknown as ReadingProfileColumns } });
    const payload: Record<string, unknown> = { ...input, history_order_at: orderAt, host_name: host, node_id: change.nodeId };
    const { host_name: ignoredHost, reading_position: ignoredPosition, ...hashPayload } = payload;
    void ignoredHost; void ignoredPosition;
    const contentHash = await iosCompanionContentHash(hashPayload);
    statements.push(...nodeReadingWriteStatements({ content_hash: contentHash, deleted_at: null, object_id: change.nodeId,
      object_type: 'node_reading', payload_json: JSON.stringify(payload), updated_at: orderAt }, { hostName: host }),
    companionMutationStatement({ contentHash, hostName: host, objectId: change.nodeId, objectType: 'node_reading', updatedAt: orderAt }));
  }
  await writeDbStatements(db, statements);
}

export async function clearCompanionHistoryLearning(db: DbPort, objectType: 'node_reading', nodeId: string) {
  const orderAt = await nextReadingOrderAtWithDb(db, { next: null, nodeId, now: new Date().toISOString() });
  await writeDbStatements(db, await clearingStatements(objectType, nodeId, orderAt, await iosCompanionHostName(db)));
}

async function clearingStatements(objectType: 'node_reading', nodeId: string, now: string, hostName: string): Promise<DbStatement[]> {
  const contentHash = await iosCompanionContentHash({ deleted_at: now, node_id: nodeId, object_type: objectType });
  const record = { object_type: objectType, object_id: nodeId, content_hash: contentHash,
    payload_json: '{}', deleted_at: now, updated_at: now };
  return [...nodeReadingWriteStatements(record),
    companionMutationStatement({ contentHash, hostName, objectId: nodeId, objectType, updatedAt: now }),
    { sql: 'UPDATE sync_object_state SET deleted_at = ? WHERE object_type = ? AND object_id = ?', params: [now, objectType, nodeId] }];
}
