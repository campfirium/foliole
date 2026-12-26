import { findNextSequentialReadingTopic } from '../../lib/core/review/sequentialReadingNextTopic';
import { getCurrentReviewSchedulerSettings } from '../features/settings/model/reviewSchedulerSettings';

import { buildContinuedReading } from './workspaceContinuedReading';
import { hasPersistentDailyFlow } from './workspaceDailyFlowMutations';
import type { ReadingReviewDomainPatch } from './workspaceReadingReviewDomain';
import type { WorkspaceState } from './workspaceStoreTypes';

/** Read or Dismiss and continue: the chosen topic becomes due now, in the same write as the action. */
export function continueIntoNextTopic(result: ReadingReviewDomainPatch, args: {
  currentNodeId: string;
  nextTopicId: string;
  now: string;
  state: Pick<WorkspaceState, 'nodeOrder' | 'nodesById' | 'reviewSession' | 'trashedNodeIds'>;
}): ReadingReviewDomainPatch | null {
  const { currentNodeId, nextTopicId, now, state } = args;
  const before = state.nodesById[nextTopicId];
  const node = result.nextNodesById[nextTopicId];
  if (!before || !node || !hasPersistentDailyFlow(state.reviewSession) || state.reviewSession.dive ||
    findNextSequentialReadingTopic({ currentNodeId, nodeOrder: state.nodeOrder, nodesById: state.nodesById,
      trashedNodeIds: state.trashedNodeIds }) !== nextTopicId) return null;
  const reading = buildContinuedReading({ node, now,
    defaultPriority: getCurrentReviewSchedulerSettings().pushQueue.defaultPriority });
  const nextNode = { ...node, reading };
  return {
    ...result,
    nextNodesById: { ...result.nextNodesById, [nextTopicId]: nextNode },
    nextNodesForSync: [...result.nextNodesForSync.filter(value => value.id !== nextTopicId), nextNode],
    sequentialChanges: [...result.sequentialChanges.filter(change => change.nodeId !== nextTopicId),
      { nodeId: nextTopicId, beforeReading: before.reading ?? null, afterReading: reading }]
  };
}
