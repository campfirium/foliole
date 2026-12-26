import { isReadingReviewItemNode } from '../features/review/model/reviewItemKind';

import { prepareWorkspaceFlowDay } from './workspaceFlowDayAction';
import { continueIntoNextTopic } from './workspaceNextTopicReading';
import { readWorkspaceReadingActionLearning } from './workspaceReadingActionLearning';
import { buildReadingReviewDomainPatch } from './workspaceReadingReviewDomain';
import {
  persistAndApplyReadingReviewPatch,
  type ReadingReviewPendingNodeIds
} from './workspaceReadingReviewHistoryCommit';
import { buildReviewActiveNodeContext } from './workspaceReviewBrowseRoot';
import {
  runtimeWorkspaceReviewPersistence,
  type WorkspaceReviewPersistenceAdapter
} from './workspaceReviewPersistence';
import type { WorkspaceState } from './workspaceStore';
import { createReadingReviewHistoryEntry } from './workspaceStoreReviewActionHelpers';
import type { DismissReviewTopicOptions } from './workspaceStoreTypes';
import type { WorkspaceTopicDismissHistoryEntry } from './workspaceTopicDismissActionHistory';

type WorkspaceSet = (
  partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)
) => void;
type WorkspaceGet = () => WorkspaceState;

interface DismissReviewPatchResult {
  historyEntry: WorkspaceTopicDismissHistoryEntry;
  nextNodesForSync: WorkspaceState['nodesById'][string][];
  nextReadingNodeId?: string;
  patch: Partial<WorkspaceState>;
}

async function buildDismissReviewPatch(args: {
  currentNodeId: string;
  nextTopicId?: string | undefined;
  now: string;
  snapshot: WorkspaceState;
  state: WorkspaceState;
}): Promise<DismissReviewPatchResult | null> {
  const nodesById = await readWorkspaceReadingActionLearning(args.state, args.currentNodeId, 'dismiss', false, args.nextTopicId);
  if (!nodesById) return null;
  const state = { ...args.state, nodesById };
  const applied = buildReadingReviewDomainPatch({
    action: 'dismiss',
    currentNodeId: args.currentNodeId,
    now: args.now,
    snapshot: { ...args.snapshot, nodesById },
    state
  });
  const result = applied && args.nextTopicId
    ? continueIntoNextTopic(applied, { ...args, nextTopicId: args.nextTopicId, state }) : applied;
  if (!result) return null;
  const nextNodeId = args.currentNodeId;
  const nextReviewSession = args.snapshot.reviewSession;
  const activeContext = buildReviewActiveNodeContext(
    args.state,
    nextNodeId ?? nextReviewSession.continueNodeId ?? null
  );
  return {
    historyEntry: createReadingReviewHistoryEntry({
      afterActiveNodeId: activeContext.activeNodeId,
      ...('browseRootNodeId' in activeContext
        ? { afterBrowseRootNodeId: activeContext.browseRootNodeId }
        : {}),
      afterReading: result.afterReading,
      afterReviewSession: nextReviewSession,
      beforeReading: result.beforeReading,
      beforeReviewSession: args.snapshot.reviewSession,
      mutationTimestamp: args.now,
      nodeId: args.currentNodeId,
      ...(result.sequentialChanges.length ? { relatedReadings: result.sequentialChanges } : {}),
      state: args.state,
      title: 'Dismiss Topic'
    }),
    ...(args.nextTopicId ? { nextReadingNodeId: args.nextTopicId } : {}),
    nextNodesForSync: result.nextNodesForSync,
    patch: {
      ...activeContext,
      nodesById: result.nextNodesById,
      reviewSession: nextReviewSession
    }
  };
}

export function createDismissReviewTopicAction(set: WorkspaceSet, get: WorkspaceGet) {
  return createDismissReviewTopicActionWithPending(set, get, new Set());
}

export function createDismissReviewTopicActionWithPending(
  set: WorkspaceSet,
  get: WorkspaceGet,
  pendingNodeIds: ReadingReviewPendingNodeIds,
  persistence: WorkspaceReviewPersistenceAdapter = runtimeWorkspaceReviewPersistence
) {
  return async (now = new Date().toISOString(), options: DismissReviewTopicOptions = {}) => {
    if (!await prepareWorkspaceFlowDay(set, get, now)) return false;
    const snapshot = get();
    const currentNodeId = snapshot.reviewSession.currentNodeId;
    if (!currentNodeId || snapshot.activeNodeId !== currentNodeId) return false;
    const currentNode = snapshot.nodesById[currentNodeId];
    if (!currentNode || !isReadingReviewItemNode(currentNode)) return false;
    if (pendingNodeIds.has(currentNodeId)) return false;
    const committed = await persistAndApplyReadingReviewPatch({
      buildPatch: state => buildDismissReviewPatch({ currentNodeId, nextTopicId: options.nextTopicId, now, snapshot, state }),
      currentNodeId,
      get,
      pendingNodeIds,
      persistence,
      set
    });
    return Boolean(committed);
  };
}
