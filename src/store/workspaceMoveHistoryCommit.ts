import type { NativeMoveNodesResult } from '../../lib/platform/nativeMoveContract';

import { pushWorkspaceUndoEntry } from './workspaceActionHistory';
import { settleApplicationAction } from './workspaceApplicationActionAdmission';
import { resolveWorkspaceBrowseRootForTarget, resolveWorkspaceBrowseRootNodeId } from './workspaceBrowseRoot';
import { mergeMoveResult } from './workspaceMoveCommit';
import { reconcileReviewSession } from './workspaceReviewSessionSync';
import type { WorkspaceState } from './workspaceStore';
import type { MoveNodesTransaction } from './workspaceStoreTreeActions';
import { createStructureMoveEntry, isWorkspaceStructureKind } from './workspaceStructureHistoryEntries';

function buildCommittedMovePatch(state: WorkspaceState, transaction: MoveNodesTransaction, result: NativeMoveNodesResult) {
  const targetPatch = mergeMoveResult(transaction.before, state, transaction.runtimePayload, result);
  if (!targetPatch) return null;
  if (state.activeNodeId !== transaction.activeNodeIdAtRequest ||
      state.browseRootNodeId !== transaction.browseRootNodeIdAtRequest) return targetPatch;
  if (!transaction.movedActiveTopic && transaction.navigation !== 'go') return targetPatch;
  if (transaction.navigation === 'stay') {
    const browseRootNodeId = resolveWorkspaceBrowseRootNodeId({ ...state, ...targetPatch });
    return { ...targetPatch, browseRootNodeId, activeNodeId: browseRootNodeId,
      reviewSession: reconcileReviewSession({ ...state, ...targetPatch }, browseRootNodeId) };
  }
  const targetNodeId = transaction.movedActiveTopic ? state.activeNodeId : transaction.targetNodeId;
  if (!targetNodeId) return targetPatch;
  return {
    ...targetPatch,
    ...(targetNodeId === state.activeNodeId ? {} : { activeNodeId: targetNodeId,
      reviewSession: reconcileReviewSession({ ...state, ...targetPatch }, targetNodeId) }),
    browseRootNodeId: resolveWorkspaceBrowseRootForTarget({
      browseRootNodeId: state.browseRootNodeId,
      intent: 'target-context',
      nodesById: targetPatch.nodesById,
      targetNodeId,
      trashedNodeIds: state.trashedNodeIds
    })
  };
}

export function commitMoveTransaction(state: WorkspaceState, transaction: MoveNodesTransaction, result: NativeMoveNodesResult) {
  if (state.libraryScope !== transaction.before.libraryScope) return null;
  const patch = buildCommittedMovePatch(state, transaction, result);
  if (!patch) return null;
  const firstRoot = state.nodesById[transaction.rootNodeIds[0] ?? ''];
  const entry = firstRoot && isWorkspaceStructureKind(firstRoot.kind)
    ? createStructureMoveEntry({
        after: { ...state, ...patch },
        before: transaction.before,
        movedNodeIds: transaction.movedNodeIds,
        rootNodeIds: transaction.rootNodeIds
      })
    : null;
  return {
    ...patch,
    ...(transaction.applicationEntry ? settleApplicationAction(state, transaction.applicationEntry.id,
      entry ? { ...entry, id: transaction.applicationEntry.id } : transaction.applicationEntry)
      : entry ? { appActionHistory: pushWorkspaceUndoEntry(state.appActionHistory, entry) } : {})
  };
}
