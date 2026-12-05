import { readNewItemLatestStudyDate } from '../../lib/core/database/newItemDiveCap.js';
import { allocateNewItemReviewDueDates, createInitialNewItemReviewProfile } from '../../lib/core/review/newItemReviewSlots.js';
import { openDatabaseConnection } from '../database/connection.js';
import { loadReviewSchedulerSettings } from '../reviewSchedulerSettings.js';

import { AgentMaterialMutationError } from './agentControlMaterialMutations.js';

type MaterialRow = { id: string; kind: string };

/** The first review of an item created over Agent Control; an imported due date is kept as given. */
export function createAgentControlItemReview(nodes: readonly MaterialRow[], parentId: string | null, now: string,
  importedDue?: string) {
  const due = importedDue ?? allocateItemDue(nodes, parentId, now);
  if (!due) {
    throw new AgentMaterialMutationError('invalid_request', 400);
  }
  return createInitialNewItemReviewProfile(due);
}

function allocateItemDue(nodes: readonly MaterialRow[], parentNodeId: string | null, now: string) {
  const { newDayStartsAtHour, newItemLoadBalancingDays } = loadReviewSchedulerSettings();
  return allocateNewItemReviewDueDates({
    batchSize: 1,
    latestFirstStudyDate: readNewItemLatestStudyDate(openDatabaseConnection().driver, { parentNodeId, now, newDayStartsAtHour }),
    newDayStartsAtHour,
    newItemLoadBalancingDays,
    nodes: readItemReviewLoad(nodes),
    now
  })[0];
}

function readItemReviewLoad(nodes: readonly MaterialRow[]) {
  const dueById = new Map(openDatabaseConnection().driver.queryAll<{ due: string; node_id: string }>(
    'SELECT node_id, due FROM node_review'
  ).map((row) => [row.node_id, row.due]));
  return nodes.map((node) => ({
    kind: node.kind,
    review: dueById.has(node.id) ? { due: dueById.get(node.id)! } : null
  }));
}
