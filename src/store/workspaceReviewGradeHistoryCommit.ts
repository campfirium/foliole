import type { WorkspaceNodeSnapshot } from '../../lib/core/database/workspaceSnapshotHelpers';
import type { DailyFlowLearningReceipt } from '../../lib/core/flow/dailyFlowContract';
import { dailyFlowOperationId } from '../../lib/core/flow/dailyFlowRetry';
import { toNodeReviewProfile } from '../features/review/model/reviewTypes';
import type { ReviewGrade } from '../features/review/model/reviewTypes';
import type { SharedReviewGradeResult } from '../features/review/model/sharedReviewGradeService';

import {
  beginWorkspaceAction,
  createEmptyWorkspaceActionHistory,
  failWorkspaceAction,
  settleWorkspaceAction
} from './workspaceActionHistory';
import { createWorkspaceActionHistoryEntryId } from './workspaceActionHistoryEntry';
import { settleApplicationAction } from './workspaceApplicationActionAdmission';
import { hasPersistentDailyFlow, saveDailyGrade } from './workspaceDailyFlowMutations';
import { mergeDailyFlowReceiptNodes } from './workspaceDailyFlowReceipt';
import { recoverWorkspaceDailyFlow } from './workspaceDailyFlowSessionActions';
import { loadFlowTargetDocument, withFlowTargetDocument, type FlowTargetDocument } from './workspaceFlowTargetDocument';
import { acceptWorkspaceHistoryCommand } from './workspaceHistoryCommandAcceptance';
import { captureWorkspaceHistoryContext, isSameWorkspaceReviewSession } from './workspaceHistoryContext';
import { isSameNodeReview } from './workspaceNodeLearningComparison';
import { createReviewGradeHistoryEntry, type WorkspaceReviewGradeHistoryEntry } from './workspaceReviewGradeActionHistory';
import type { WorkspaceReviewGradeObserver } from './workspaceReviewGradeObserver';
import type { WorkspaceReviewPersistenceAdapter } from './workspaceReviewPersistence';
import type { WorkspaceState } from './workspaceStore';
import {
  buildGradedReviewState,
  persistReviewGradeMutation
} from './workspaceStoreReviewActionHelpers';

type WorkspaceSet = (
  partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)
) => void;

function beginReviewGradeHistory(set: WorkspaceSet, entry: WorkspaceReviewGradeHistoryEntry, before: WorkspaceState) {
  let began = false;
  acceptWorkspaceHistoryCommand(set, 'preserve', (state) => {
    if (state.appActionHistory.applying || state.appActionHistory.pendingAction ||
        state.appActionHistory.pendingCreate) return state;
    if (state.libraryScope !== before.libraryScope || !isReviewGradeApplicable(state, entry, before.nodesById)) return state;
    began = true;
    return { appActionHistory: beginWorkspaceAction(state.appActionHistory, entry) };
  });
  return began;
}

function isReviewGradeApplicable(state: WorkspaceState, entry: WorkspaceReviewGradeHistoryEntry, beforeNodes: WorkspaceState['nodesById']) {
  const node = state.nodesById[entry.nodeId];
  return Boolean(node && !state.trashedNodeIds.includes(entry.nodeId) &&
    isSameNodeReview(node, beforeNodes[entry.nodeId]) &&
    isSameWorkspaceReviewSession(state.reviewSession, entry.beforeContext.reviewSession));
}

function settleReviewGradeHistory(set: WorkspaceSet, gradedState: NonNullable<ReturnType<typeof buildGradedReviewState>>,
  beforeNodes: WorkspaceState['nodesById'], target: FlowTargetDocument | null, receiptNodes?: Record<string, WorkspaceNodeSnapshot>, receiptLearning?: Record<string, DailyFlowLearningReceipt>) {
  let applied = false;
  let undoRequested = false;
  const entry = gradedState.historyEntry;
  set((state) => {
    const applicable = state.appActionHistory.pendingAction?.entry.id === entry.id &&
      isReviewGradeApplicable(state, entry, beforeNodes);
    if (!applicable) {
      if (state.appActionHistory.application) { applied = true; return settleApplicationAction(state, entry.id, entry); }
      return { appActionHistory: createEmptyWorkspaceActionHistory() };
    }
    const settled = settleWorkspaceAction({ ...state.appActionHistory,
      pendingAction: { ...state.appActionHistory.pendingAction!, entry }
    }, entry.id);
    applied = true;
    undoRequested = settled.undoRequested;
    return { ...gradedState.patch,
      nodesById: withFlowTargetDocument({ ...mergeDailyFlowReceiptNodes(state.nodesById, beforeNodes, receiptNodes, receiptLearning), ...Object.fromEntries(Object.entries(gradedState.patch.nodesById).filter(([id]) => !state.nodesById[id])), [entry.nodeId]: {
        ...state.nodesById[entry.nodeId]!, review: entry.afterReview
      } }, target),
      appActionHistory: settled.history };
  });
  return { applied, undoRequested };
}

type GradeCommitArgs = {
  applicationEntryId?: string;
  currentNodeId: string;
  get: () => WorkspaceState;
  grade: ReviewGrade;
  now: string;
  observer?: WorkspaceReviewGradeObserver;
  persistence: WorkspaceReviewPersistenceAdapter;
  result: SharedReviewGradeResult;
  rendererBefore?: WorkspaceState;
  set: WorkspaceSet;
  snapshot: WorkspaceState;
};

export async function commitWorkspaceReviewGrade(args: GradeCommitArgs) {
  const entry = createPendingGradeEntry(args);
  args.observer?.stage('history-admission');
  if (!beginReviewGradeHistory(args.set, entry, args.rendererBefore ?? args.snapshot)) return false;
  let review: WorkspaceReviewGradeHistoryEntry['afterReview'] = args.result.nodePatch.review;
  let persisted: boolean;
  let persistedSession: WorkspaceState['reviewSession'] | undefined;
  let persistedSource: WorkspaceState['reviewSession'] | undefined;
  let receiptLearning: Record<string, DailyFlowLearningReceipt> | undefined;
  let receiptNodes: Record<string, WorkspaceNodeSnapshot> | undefined;
  let mutationTimestamp = args.now;
  try {
    const result = await persistWorkspaceGrade(args, entry);
    args.observer?.stage('persist-rejected');
    persisted = Boolean(result);
    if (result && typeof result !== 'boolean' && 'mutationTimestamp' in result && result.mutationTimestamp) mutationTimestamp = result.mutationTimestamp;
    if (result && typeof result !== 'boolean' && 'session' in result) { persistedSession = result.session; receiptNodes = result.nodes; receiptLearning = result.learning; persistedSource = result.sourceSession; }
    if (result && typeof result !== 'boolean') review = result.card ? toNodeReviewProfile(result.card) : null;
  } catch (error) {
    args.observer?.stage('persist-error');
    await recoverWorkspaceDailyFlow(args.set, args.get, error, args.now);
    persisted = false;
  }
  if (!persisted) {
    args.set((state) => ({
      appActionHistory: failWorkspaceAction(state.appActionHistory, entry.id)
    }));
    return false;
  }
  if (persistedSession) {
    args.observer?.saved(args.grade, args.currentNodeId, review?.due ?? null, args.result.reviewedAt, persistedSession.currentNodeId);
  }
  args.observer?.stage('projection');
  const computed = buildGradedReviewState({ snapshot: { ...args.snapshot, nodesById: mergeDailyFlowReceiptNodes(args.snapshot.nodesById, {}, receiptNodes, receiptLearning) }, currentNodeId: args.currentNodeId,
    nodePatch: { review }, now: args.now, ...(persistedSession ? { persistedSession } : {}) });
  if (!computed) return false;
  const gradedState = { ...computed, historyEntry: { ...computed.historyEntry, id: entry.id,
    mutationTimestamp,
    ...(persistedSource ? { beforeContext: { ...computed.historyEntry.beforeContext, reviewSession: persistedSource } } : {}) } };
  const target = await loadFlowTargetDocument(args.get().nodesById, gradedState.patch.activeNodeId);
  const { applied, undoRequested } = settleReviewGradeHistory(args.set, gradedState, (args.rendererBefore ?? args.snapshot).nodesById, target, receiptNodes, receiptLearning);
  if (!applied) {
    args.observer?.stage('projection-rejected');
    return false;
  }
  if (undoRequested) args.get().undoWorkspaceAction(gradedState.historyEntry.id);
  args.observer?.stage(null);
  return true;
}

function persistWorkspaceGrade(args: GradeCommitArgs, entry: WorkspaceReviewGradeHistoryEntry) {
  if (hasPersistentDailyFlow(args.snapshot.reviewSession)) {
    return saveDailyGrade(args.snapshot.reviewSession, entry, {
      nodeId: args.currentNodeId,
      grade: args.grade,
      reviewedAt: args.result.reviewedAt,
      schedulerVersion: args.result.schedulerVersion,
      cardBefore: args.result.cardBefore,
      cardAfter: args.result.cardAfter
    }, args.get().nodesById);
  }
  return persistReviewGradeMutation({
    currentNodeId: args.currentNodeId,
    opId: entry.id,
    grade: args.grade,
    reviewedAt: args.result.reviewedAt,
    schedulerVersion: args.result.schedulerVersion,
    cardBefore: args.result.cardBefore,
    cardAfter: args.result.cardAfter
  }, args.persistence);
}

function createPendingGradeEntry(args: Parameters<typeof commitWorkspaceReviewGrade>[0]) {
  const context = captureWorkspaceHistoryContext(args.snapshot);
  return createReviewGradeHistoryEntry({
    afterContext: context,
    afterReview: args.result.nodePatch.review,
    beforeContext: context,
    beforeReview: args.snapshot.nodesById[args.currentNodeId]?.review ?? null,
    id: args.applicationEntryId ?? (args.snapshot.reviewSession.daily ? dailyFlowOperationId(args.snapshot.reviewSession.daily, args.currentNodeId, `grade:${args.grade}`) : createWorkspaceActionHistoryEntryId()),
    mutationTimestamp: args.now,
    nodeId: args.currentNodeId
  });
}
