import type { WorkspaceNodeSnapshot } from '../../lib/core/database/workspaceSnapshotHelpers';
import type { DailyFlowLearningReceipt } from '../../lib/core/flow/dailyFlowContract';
import { isDailyFlowNoOtherTopics } from '../../lib/core/flow/dailyFlowSoonOutcome';
import type { Node } from '../features/nodes/model/nodeTypes';

import {
  beginWorkspaceAction,
  createEmptyWorkspaceActionHistory,
  failWorkspaceAction,
  settleWorkspaceAction
} from './workspaceActionHistory';
import { applyReadingSnapshot, applyRelatedReadingSnapshots} from './workspaceActionHistoryReading';
import { settleApplicationAction } from './workspaceApplicationActionAdmission';
import type { ApplicationHistory } from './workspaceApplicationHistory';
import { projectApplicationWorkspaceHistory } from './workspaceApplicationWorkspaceHistory';
import { hasPersistentDailyFlow, saveDailyReading } from './workspaceDailyFlowMutations';
import { mergeDailyFlowReceiptNodes } from './workspaceDailyFlowReceipt';
import { recoverWorkspaceDailyFlow } from './workspaceDailyFlowSessionActions';
import { loadFlowTargetDocument, withFlowTargetDocument, type FlowTargetDocument } from './workspaceFlowTargetDocument';
import { acceptWorkspaceHistoryCommand } from './workspaceHistoryCommandAcceptance';
import { isSameWorkspaceReviewSession } from './workspaceHistoryContext';
import { isSameNodeReading } from './workspaceNodeLearningComparison';
import { isWorkspacePartialPersistenceError } from './workspacePersistenceFailure';
import { buildReviewActiveNodeContext } from './workspaceReviewBrowseRoot';
import {
  runtimeWorkspaceReviewPersistence,
  type WorkspaceReviewPersistenceAdapter
} from './workspaceReviewPersistence';
import type { WorkspaceState } from './workspaceStore';
import { resolveTopicReadingHistoryApply, type WorkspaceTopicDismissHistoryEntry } from './workspaceTopicDismissActionHistory';

type WorkspaceSet = (
  partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)
) => void;
type WorkspaceGet = () => WorkspaceState;

export type ReadingReviewPendingNodeIds = Set<string>;

export interface ReadingReviewPatchResult {
  historyEntry: WorkspaceTopicDismissHistoryEntry;
  nextNodesForSync: Node[];
  patch: Partial<WorkspaceState>;
  completedReviewDay?: string;
  nextReadingNodeId?: string;
  receiptLearning?: Record<string, DailyFlowLearningReceipt>;
  receiptNodes?: Record<string, WorkspaceNodeSnapshot>;
  beforeNodes?: Record<string, Node>;
}

export function persistReadingReviewNodes(
  nodes: Node[],
  persistence: WorkspaceReviewPersistenceAdapter = runtimeWorkspaceReviewPersistence
) {
  return persistence.persistReadingNodes(nodes);
}

function applyCommittedReadingPatch(state: WorkspaceState, result: ReadingReviewPatchResult,
  beforeReviewSession: WorkspaceState['reviewSession'], target: FlowTargetDocument | null) {
  const entry = result.historyEntry;
  const node = state.nodesById[entry.nodeId];
  const apply = resolveTopicReadingHistoryApply(entry, 'redo');
  const affectedIds = [entry.nodeId, ...apply.relatedReadings.map(({ nodeId }) => nodeId)];
  const applicable = node && state.appActionHistory.pendingAction?.entry.id === entry.id &&
    !affectedIds.some(id => state.trashedNodeIds.includes(id)) &&
    affectedIds.every(id => state.nodesById[id] && isSameNodeReading(state.nodesById[id], result.beforeNodes?.[id])) &&
    isSameWorkspaceReviewSession(state.reviewSession, beforeReviewSession);
  if (!applicable) return null;
  const nodesById = { ...mergeDailyFlowReceiptNodes(state.nodesById, result.beforeNodes ?? state.nodesById, result.receiptNodes, result.receiptLearning), [entry.nodeId]: applyReadingSnapshot(node, entry.afterReading) };
  applyRelatedReadingSnapshots({ nextNodesById: nodesById, readings: apply.relatedReadings });
  const settled = settleWorkspaceAction(state.appActionHistory, entry.id);
  return {
    patch: { ...result.patch, nodesById: withFlowTargetDocument(nodesById, target), appActionHistory: settled.history },
    undoRequested: settled.undoRequested
  };
}

function settleCommittedReadingPatch(set: WorkspaceSet, result: ReadingReviewPatchResult,
  beforeReviewSession: WorkspaceState['reviewSession'], target: FlowTargetDocument | null) {
  let applied = false;
  let undoRequested = false;
  set((state) => {
    const committed = applyCommittedReadingPatch(state, result, beforeReviewSession, target);
    if (!committed) {
      if (state.appActionHistory.application && result.historyEntry) { applied = true; return settleApplicationAction(state, result.historyEntry.id, result.historyEntry); }
      return { appActionHistory: createEmptyWorkspaceActionHistory() };
    }
    applied = true;
    undoRequested = committed.undoRequested;
    return committed.patch;
  });
  return { applied, undoRequested };
}

type SoonAdmission = { before: ApplicationHistory; admitted: ApplicationHistory };

function failReadingAction(history: WorkspaceState['appActionHistory'], entryId: string, soon?: SoonAdmission) {
  const failed = failWorkspaceAction(history, entryId);
  const application = failed.application;
  if (!soon || !application || history.pendingAction?.entry.id !== entryId ||
    application.sessionId !== soon.admitted.sessionId || application.branch !== soon.admitted.branch) return failed;

  // The rejected Soon was the last admission. Keep updates to older operations while restoring
  // the redo stack and any oldest entry trimmed by that admission.
  const { before, admitted } = soon;
  const oldestAdmittedOrder = admitted.undo[0]?.order ?? Infinity;
  const evicted = before.undo.filter(operation => operation.order < oldestAdmittedOrder);
  const undo = [...evicted, ...application.undo];
  const missing = before.requests.findIndex(request =>
    !undo.some(operation => operation.id === request.operationId) &&
    !before.redo.some(operation => operation.id === request.operationId));
  return projectApplicationWorkspaceHistory(failed, { ...before, undo,
    requests: missing < 0 ? before.requests : before.requests.slice(0, missing) });
}

export async function persistAndApplyReadingReviewPatch(args: {
  buildPatch: (state: WorkspaceState) => ReadingReviewPatchResult | null | Promise<ReadingReviewPatchResult | null>;
  currentNodeId: string;
  get: WorkspaceGet;
  pendingNodeIds: ReadingReviewPendingNodeIds;
  persistence: WorkspaceReviewPersistenceAdapter;
  set: WorkspaceSet;
}) {
  args.pendingNodeIds.add(args.currentNodeId);
  try {
    const before = args.get();
    const result = await args.buildPatch(before);
    if (!result || args.get().libraryScope !== before.libraryScope || args.get().reviewSession !== before.reviewSession) return false;
    result.beforeNodes = before.nodesById;
    const beforeReviewSession = before.reviewSession;
    let began = false;
    let soonAdmission: SoonAdmission | undefined;
    acceptWorkspaceHistoryCommand(args.set, 'preserve', (state) => {
      const ids = [result.historyEntry.nodeId, ...(result.historyEntry.relatedReadings ?? []).map(value => value.nodeId)];
      if (state.appActionHistory.applying || state.appActionHistory.pendingAction ||
          state.appActionHistory.pendingCreate || ids.some(id => !state.nodesById[id] || state.trashedNodeIds.includes(id) ||
            !isSameNodeReading(state.nodesById[id], before.nodesById[id]))) return state;
      began = true;
      const appActionHistory = beginWorkspaceAction(state.appActionHistory, result.historyEntry);
      if (result.historyEntry.title === 'Soon Topic' && state.appActionHistory.application && appActionHistory.application) {
        soonAdmission = { before: state.appActionHistory.application, admitted: appActionHistory.application };
      }
      return { appActionHistory };
    });
    if (!began) return false;
    let persisted = false;
    let invalidPersistence = false;
    let blockedSoon: unknown;
    try {
      persisted = await persistPreparedReading(args.get, result, args.persistence);
    } catch (error) {
      if (isDailyFlowNoOtherTopics(error)) blockedSoon = error;
      else await recoverWorkspaceDailyFlow(args.set, args.get, error, result.historyEntry.mutationTimestamp);
      invalidPersistence = isWorkspacePartialPersistenceError(error);
      persisted = false;
    }
    if (!persisted) {
      args.set((state) => ({
        appActionHistory: invalidPersistence
          ? createEmptyWorkspaceActionHistory()
          : failReadingAction(state.appActionHistory, result.historyEntry.id, blockedSoon ? soonAdmission : undefined)
      }));
      if (blockedSoon) throw blockedSoon;
      return false;
    }
    const target = await loadFlowTargetDocument(args.get().nodesById, result.patch.activeNodeId);
    const { applied, undoRequested } = settleCommittedReadingPatch(args.set, result, beforeReviewSession, target);
    if (!applied) return false;
    if (undoRequested) args.get().undoWorkspaceAction(result.historyEntry.id);
    const nextActiveNodeId = result.patch.reviewSession?.currentNodeId ?? result.patch.reviewSession?.continueNodeId;
    return { nextActiveNodeId, succeeded: true };
  } finally {
    args.pendingNodeIds.delete(args.currentNodeId);
  }
}

async function persistPreparedReading(get: WorkspaceGet, result: ReadingReviewPatchResult,
  persistence: WorkspaceReviewPersistenceAdapter) {
      if (hasPersistentDailyFlow(get().reviewSession)) {
        const saved = await saveDailyReading(get().reviewSession, result.historyEntry,
          result.historyEntry.mutationTimestamp, result.patch.reviewSession!, result.completedReviewDay, get().nodesById, result.nextReadingNodeId);
        for (const value of saved.appliedReadings ?? []) {
          if (value.nodeId === result.historyEntry.nodeId) result.historyEntry.beforeReading = value.before;
          const related = result.historyEntry.relatedReadings?.find(item => item.nodeId === value.nodeId);
          if (related) related.beforeReading = value.before;
        }
        if (saved.mutationTimestamp) result.historyEntry.mutationTimestamp = saved.mutationTimestamp;
        for (const value of saved.readings ?? []) {
          if (value.nodeId === result.historyEntry.nodeId) result.historyEntry.afterReading = value.reading;
          const related = result.historyEntry.relatedReadings?.find(item => item.nodeId === value.nodeId);
          if (related) related.afterReading = value.reading;
        }
        if (saved.sourceSession) result.historyEntry.beforeContext.reviewSession = saved.sourceSession;
        if (saved.learning) result.receiptLearning = saved.learning;
        if (saved.nodes) result.receiptNodes = saved.nodes;
        const active = buildReviewActiveNodeContext(get(), saved.session.currentNodeId ?? saved.session.continueNodeId ?? null);
        Object.assign(result.patch, active);
        Object.assign(result.historyEntry.afterContext, active);
        result.patch.reviewSession = saved.session;
        result.historyEntry.afterContext.reviewSession = saved.session;
        return true;
      } else {
        if (result.historyEntry.title === 'Postpone Topic') return persistence.persistReadingNodes(
          result.nextNodesForSync, result.historyEntry.mutationTimestamp);
        return result.completedReviewDay
          ? await persistence.persistReadingNodes(result.nextNodesForSync, undefined, result.completedReviewDay)
          : await persistReadingReviewNodes(result.nextNodesForSync, persistence);
      }
}
