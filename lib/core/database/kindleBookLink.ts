import type { NativeMoveNodesArgs } from '../../platform/nativeMoveContract.js';
import type { PushQueuePriority } from '../review/unifiedPushQueueRules.js';

import type { DatabaseDriver } from './driver.js';
import { retargetTopicLinks } from './kindleBookLinkTargets.js';
import { loadNodeBodyResolution } from './nodeBodyResolution.js';
import { moveNodes } from './nodeMoveMutations.js';
import { readMoveParentOrder } from './nodeMoveStructure.js';
import { softDeleteNodes } from './nodeMutations.js';
import { type NodeReadingSyncPayload, saveNodeReadingStateWithSync } from './nodeReadingSyncState.js';
import { requireDatabaseHostName } from './syncHostIdentity.js';

/** Moves highlights out of the Kindle topic into the texts they belong to, with all that hangs on them. */
export function moveHighlightsToBook(driver: DatabaseDriver, input: {
  defaultPriority?: PushQueuePriority;
  importedAt: string;
  kindleTopicId: string;
  moves: Array<{ nodeId: string; parentNodeId: string }>;
}) {
  if (input.moves.length === 0) return [];
  const moved = new Set(input.moves.map(({ nodeId }) => nodeId));
  const parentOrders = [...new Set([input.kindleTopicId, ...input.moves.map(({ parentNodeId }) => parentNodeId)])]
    .map((parentNodeId): NativeMoveNodesArgs['parentOrders'][number] => {
      const expectedChildIds = readMoveParentOrder(driver, parentNodeId).visibleIds;
      return { childIds: [...expectedChildIds.filter((id) => !moved.has(id)),
        ...input.moves.filter((move) => move.parentNodeId === parentNodeId).map(({ nodeId }) => nodeId)], expectedChildIds, parentNodeId };
    });
  const result = moveNodes(driver, { defaultPriority: input.defaultPriority ?? 5, maintainSequentialReading: false,
    nodes: input.moves.map(({ nodeId, parentNodeId }) => ({ expectedParentNodeId: input.kindleTopicId, nodeId, parentNodeId,
      updatedAt: input.importedAt })), parentOrders });
  return result.readings.map(({ nodeId }) => nodeId);
}

interface ScheduleRow {
  [column: string]: unknown;
  interval_duration_ms: number;
  interval_growth_factor: number;
  last_handled_at: string;
  next_at: string;
  priority: number;
  repetition_count: number;
  state: NodeReadingSyncPayload['state'];
}

/** The book goes on where the reading of its highlights stood, unless it has been read on its own before. */
function handOverSchedule(driver: DatabaseDriver, input: { importedAt: string; kindleTopicId: string; targetNodeId: string }) {
  const read = (nodeId: string) => driver.queryOne<ScheduleRow>('SELECT * FROM node_reading WHERE node_id = ?', [nodeId]);
  const schedule = read(input.kindleTopicId);
  const sequential = driver.queryOne('SELECT 1 FROM nodes WHERE id = ? AND sequential_reading_enabled = 1', [input.targetNodeId]);
  if (!schedule || sequential || (read(input.targetNodeId)?.repetition_count ?? 0) > 0) return [];
  const hostName = requireDatabaseHostName(driver);
  const position = driver.queryOne<{ reading_position: number }>(
    'SELECT reading_position FROM node_reading_host_state WHERE node_id = ? AND host_name = ?', [input.targetNodeId, hostName]);
  saveNodeReadingStateWithSync(driver, { hostName, nodeId: input.targetNodeId, updatedAt: input.importedAt, reading: {
    intervalDurationMs: schedule.interval_duration_ms, intervalGrowthFactor: schedule.interval_growth_factor,
    lastHandledAt: schedule.last_handled_at, nextAt: schedule.next_at, priority: schedule.priority,
    readingPosition: position?.reading_position ?? 0, repetitionCount: schedule.repetition_count, state: schedule.state
  } });
  driver.execute(`UPDATE nodes SET updated_at = ?, sync_dirty = 1,
      priority = COALESCE((SELECT priority FROM nodes WHERE id = ?), priority) WHERE id = ?`,
  [input.importedAt, input.kindleTopicId, input.targetNodeId]);
  return [input.targetNodeId];
}

/**
 * Puts an emptied Kindle topic in Trash and lets the book take its place. One with anything of the user's in it
 * stays, and so does everything that refers to it.
 */
export function retireKindleTopic(driver: DatabaseDriver, input: {
  importedAt: string; kindleTopicId: string; leftBehind: string[]; targetNodeId: string;
}) {
  const leftBehind = new Set(input.leftBehind);
  const children = driver.queryAll<{ id: string }>('SELECT id FROM nodes WHERE parent_id = ? AND deleted_at IS NULL', [input.kindleTopicId]);
  const body = loadNodeBodyResolution(driver, input.kindleTopicId)?.content;
  if (body === undefined || body.trim() || children.some(({ id }) => !leftBehind.has(id))) return { changedNodeIds: [], topicTrashed: false };
  const scheduled = handOverSchedule(driver, input);
  const relinked = retargetTopicLinks(driver, { fromNodeId: input.kindleTopicId, toNodeId: input.targetNodeId, updatedAt: input.importedAt });
  const trashed = [input.kindleTopicId, ...children.map(({ id }) => id)];
  softDeleteNodes(driver, { deletedAt: input.importedAt, nodeIds: trashed });
  driver.execute('UPDATE nodes SET last_modified_by_host_name = ?, sync_dirty = 1 WHERE id IN (SELECT value FROM json_each(?))',
    [requireDatabaseHostName(driver), JSON.stringify(trashed)]);
  return { changedNodeIds: [...scheduled, ...relinked, ...trashed], topicTrashed: true };
}
