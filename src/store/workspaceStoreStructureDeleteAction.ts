import { getStoredAppLocale } from '../shared/localization/appLanguage';
import { translate } from '../shared/localization/translations';
import { showAppRuntimeNotice } from '../shared/ui/AppRuntimeNotice';

import {
  beginWorkspaceAction,
  createEmptyWorkspaceActionHistory,
  failWorkspaceAction,
  settleWorkspaceAction
} from './workspaceActionHistory';
import { settleApplicationAction } from './workspaceApplicationActionAdmission';
import {
  applyWorkspaceDeleteContinuation, captureSettledDeleteContext, type WorkspaceDeleteContinuation
} from './workspaceDeleteContinuation';
import { createWorkspaceDeleteHistoryEntry, type WorkspaceDeleteHistoryEntry } from './workspaceDeleteHistoryEntry';
import { acceptWorkspaceHistoryCommand } from './workspaceHistoryCommandAcceptance';
import type { WorkspaceState } from './workspaceStore';
import { persistNodeOpened } from './workspaceStoreNodeOpenState';
import { computeDeleteNodesMutation, type DeleteNodeMutationResult } from './workspaceTrashMutations';
import { commitSoftDeleteMutation, createTrashParentUpdates, type TrashRuntimeHandlers } from './workspaceTrashRuntimeCommit';

type WorkspaceSet = (
  partial: WorkspaceState | Partial<WorkspaceState> | ((state: WorkspaceState) => WorkspaceState | Partial<WorkspaceState>)
) => void;

const TRASH_NOTICE_DURATION_MS = 8000;

function getTrashNoticeMessage(kind: 'folder' | 'topic') {
  return `${kind === 'folder' ? 'Folder' : 'Topic'} moved to Trash`;
}

function showTrashUndoNotice(entry: WorkspaceDeleteHistoryEntry, get: () => WorkspaceState) {
  if (entry.kind === 'item') return;
  showAppRuntimeNotice(
    getTrashNoticeMessage(entry.kind),
    'success',
    {
      label: 'Undo',
      onSelect: () => {
        if (get().appActionHistory.application) void get().restoreApplicationNode?.(entry.rootNodeId, entry.nodeIds);
        else get().undoWorkspaceAction(entry.id);
      }
    },
    {
      durationMs: TRASH_NOTICE_DURATION_MS,
      presentation: 'trash-row',
      restoreNodeId: entry.rootNodeId
    }
  );
}

function isExactNodeSet(expectedNodeIds: string[], actualNodeIds: string[]) {
  if (expectedNodeIds.length !== actualNodeIds.length) return false;
  const actual = new Set(actualNodeIds);
  return expectedNodeIds.every((nodeId) => actual.has(nodeId));
}

async function commitWorkspaceDelete(
  runtimeHandlers: TrashRuntimeHandlers,
  mutation: DeleteNodeMutationResult
) {
  let result;
  try {
    result = await runtimeHandlers.syncSoftDeleteNodes({
      deletedAt: mutation.deletedAt,
      nodeIds: mutation.nodeIds,
      ...createTrashParentUpdates(mutation.parentNodesToSync)
    });
  } catch {
    return { status: 'failed' as const };
  }
  if (!result) return { status: 'failed' as const };
  if (!isExactNodeSet(mutation.nodeIds, result.deletedNodeIds)) return { status: 'invalid' as const };
  return { deletedNodeIds: result.deletedNodeIds, status: 'applied' as const };
}

function createDeleteEntry(snapshot: WorkspaceState, mutation: DeleteNodeMutationResult) {
  const rootNodeId = mutation.nodeIds[0];
  const kind = rootNodeId ? snapshot.nodesById[rootNodeId]?.kind : null;
  if (!rootNodeId || !kind) return null;
  return createWorkspaceDeleteHistoryEntry({
    afterState: { ...snapshot, ...mutation.patch },
    beforeState: snapshot,
    kind,
    mutation,
    rootNodeId
  });
}

async function deleteWithWorkspaceHistory(args: {
  continuation: WorkspaceDeleteContinuation | undefined;
  get: () => WorkspaceState;
  nodeIds: string[];
  runtimeHandlers: TrashRuntimeHandlers;
  set: WorkspaceSet;
}) {
  const snapshot = args.get();
  if (snapshot.appActionHistory.applying || snapshot.appActionHistory.pendingAction ||
      snapshot.appActionHistory.pendingCreate) return;
  const mutation = computeDeleteNodesMutation(snapshot, args.nodeIds);
  if (!mutation) return;
  const entry = createDeleteEntry(snapshot, mutation);
  if (!entry) return;
  acceptWorkspaceHistoryCommand(args.set, 'workspace', (state) => ({
    appActionHistory: beginWorkspaceAction(state.appActionHistory, entry)
  }));
  const result = await commitWorkspaceDelete(args.runtimeHandlers, mutation);
  let committed = false;
  let undoRequested = false;
  let openedId: string | null = null;
  const settleContinuation = (state: WorkspaceState, current: DeleteNodeMutationResult) => {
    const patch = applyWorkspaceDeleteContinuation(state, current, args.continuation);
    if (patch === current.patch) return { patch, historyEntry: entry };
    const id = patch.activeNodeId;
    if (id && state.nodesById[id]?.kind !== 'folder') openedId = id;
    return { patch, historyEntry: captureSettledDeleteContext(entry, state, patch) };
  };
  args.set((state) => {
    if (state.appActionHistory.application && result.status === 'applied') {
      committed = true;
      const exact = computeDeleteNodesMutation(state, result.deletedNodeIds, mutation.deletedAt, 'receipt');
      const settled = exact ? settleContinuation(state, exact) : null;
      return { ...(settled?.patch ?? {}), ...settleApplicationAction(state, entry.id, settled?.historyEntry ?? entry) };
    }
    const pendingMatches = state.appActionHistory.pendingAction?.entry.id === entry.id;
    if (!pendingMatches || result.status === 'invalid') {
      return { appActionHistory: createEmptyWorkspaceActionHistory() };
    }
    if (result.status === 'failed') {
      return { appActionHistory: failWorkspaceAction(state.appActionHistory, entry.id) };
    }
    const currentMutation = computeDeleteNodesMutation(state, result.deletedNodeIds, mutation.deletedAt);
    if (!currentMutation || !isExactNodeSet(mutation.nodeIds, currentMutation.nodeIds)) {
      return { appActionHistory: createEmptyWorkspaceActionHistory() };
    }
    const { patch, historyEntry } = settleContinuation(state, currentMutation);
    const settled = settleWorkspaceAction(state.appActionHistory, entry.id, historyEntry);
    committed = true;
    undoRequested = settled.undoRequested;
    return { ...patch, appActionHistory: settled.history };
  });
  if (!committed) {
    showAppRuntimeNotice(translate(getStoredAppLocale(), 'desktop.feedback.moveToTrashFailed'), 'error');
    return;
  }
  if (openedId) void persistNodeOpened(args.set, openedId, new Date().toISOString());
  showTrashUndoNotice(entry, args.get);
  if (undoRequested) args.get().undoWorkspaceAction(entry.id);
}

async function deleteWithoutWorkspaceHistory(
  set: WorkspaceSet,
  runtimeHandlers: TrashRuntimeHandlers,
  nodeIds: string[]
) {
  let mutation: DeleteNodeMutationResult | null = null;
  set((state) => {
    mutation = computeDeleteNodesMutation(state, nodeIds);
    return state;
  });
  const result = await commitSoftDeleteMutation(runtimeHandlers, mutation);
  set((state) => {
    const committed = result && mutation
      ? computeDeleteNodesMutation(state, result.deletedNodeIds, mutation.deletedAt, 'receipt') : null;
    return committed?.patch ?? state;
  });
}

export function createDeleteNodesAction(
  set: WorkspaceSet,
  runtimeHandlers: TrashRuntimeHandlers,
  get?: () => WorkspaceState
): WorkspaceState['deleteNodes'] {
  return async (nodeIds, continuation) => {
    if (get) await deleteWithWorkspaceHistory({ continuation, get, nodeIds, runtimeHandlers, set });
    else await deleteWithoutWorkspaceHistory(set, runtimeHandlers, nodeIds);
  };
}
