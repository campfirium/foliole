import type { PersistOptions } from 'zustand/middleware';

import { resolveWorkspaceSnapshotActiveNodeId } from '../../lib/core/database/workspaceSnapshotContract';
import { createEmptyEditorOperationHistory } from '../features/editor/model/editorOperationHistory';
import { ensureInboxNodeInSnapshot } from '../features/nodes/model/specialNodes';
import { hasWorkspaceRuntimeRepository } from '../shared/platform/workspaceRuntimeRepository';

import { createEmptyWorkspaceActionHistory } from './workspaceActionHistory';
import { publishApplicationHistories } from './workspaceApplicationHistoryPublish';
import { resolveWorkspaceBrowseRootNodeId } from './workspaceBrowseRoot';
import { mergeHydratedWorkspaceMembership, mergeNodeOpenStateById } from './workspaceHydrateObjectMerge';
import { parsePersistedWorkspaceState } from './workspacePersistedStateParser';
import { workspacePersistStoreStorage } from './workspacePersistStorage';
import { resolveReviewSessionModePreference } from './workspaceReviewSessionModePreference';
import { reconcileReviewSession } from './workspaceReviewSessionSync';
import type { WorkspacePersistedState, WorkspaceState } from './workspaceStore';
import { withWorkspaceRendererBoundary } from './workspaceStoreRendererBoundary';

function canKeepCurrentActiveNode(current: WorkspaceState, next: WorkspaceState) {
  const normalizedNext = ensureInboxNodeInSnapshot({
    activeNodeId: next.activeNodeId,
    nodeOrder: next.nodeOrder,
    nodesById: next.nodesById,
    trashedNodeIds: next.trashedNodeIds
  });
  return current.isHydrated &&
    resolveWorkspaceSnapshotActiveNodeId({
      activeNodeId: current.activeNodeId,
      nodeOrder: normalizedNext.nodeOrder,
      nodesById: normalizedNext.nodesById
    }) === current.activeNodeId;
}

function resolveMergedActiveNodeId(current: WorkspaceState, next: WorkspaceState) {
  return canKeepCurrentActiveNode(current, next) ? current.activeNodeId : next.activeNodeId;
}

function toPersistedReviewSession(reviewSession: WorkspaceState['reviewSession']) {
  const persistedReviewSession = { ...reviewSession };
  delete persistedReviewSession.soonNodeIds;
  return persistedReviewSession;
}

export function partializeWorkspaceState(state: WorkspaceState): WorkspacePersistedState {
  if (hasWorkspaceRuntimeRepository()) {
    return state;
  }

  return {
    activeNodeId: state.activeNodeId,
    browseRootNodeId: state.browseRootNodeId,
    capturedWorkspaceVersion: state.capturedWorkspaceVersion,
    ...(state.diveTargets ? { diveTargets: state.diveTargets } : {}),
    layout: state.layout,
    nodeOpenStateById: state.nodeOpenStateById,
    nodeViewById: state.nodeViewById,
    nodeOrder: state.nodeOrder,
    nodesById: state.nodesById,
    rendererBoundaryKeepNodeIds: state.rendererBoundaryKeepNodeIds,
    reviewSession: toPersistedReviewSession(state.reviewSession),
    reviewSessionMode: state.reviewSessionMode,
    reviewSessionModeExpiresAt: state.reviewSessionModeExpiresAt,
    trashedNodeDeletedAtById: state.trashedNodeDeletedAtById,
    trashedNodeIds: state.trashedNodeIds,
    untitledSequenceByParent: state.untitledSequenceByParent
  };
}

function createWorkspaceSessionHistories(current: WorkspaceState, persisted: Partial<WorkspacePersistedState>) {
  const sameLibrary = persisted.libraryScope === undefined || current.libraryScope === persisted.libraryScope;
  return {
    appActionHistory: createEmptyWorkspaceActionHistory(),
    editorOperationHistory: sameLibrary ? current.editorOperationHistory : createEmptyEditorOperationHistory()
  };
}

export function createWorkspaceStorePersistConfig(
  onHydrated: (error?: unknown) => void,
  now: () => Date = () => new Date()
): PersistOptions<WorkspaceState, WorkspacePersistedState> {
  return {
    name: 'foliole-workspace-v1',
    skipHydration: true,
    storage: workspacePersistStoreStorage,
    partialize: partializeWorkspaceState,
    merge: (persistedState, current) => {
      const persisted = parsePersistedWorkspaceState(persistedState);
      const reviewSessionModePreference = resolveReviewSessionModePreference(
        persisted.reviewSessionMode ?? current.reviewSessionMode,
        persisted.reviewSessionModeExpiresAt ?? current.reviewSessionModeExpiresAt,
        now().toISOString()
      );
      const nextState = {
        ...current,
        ...persisted,
        ...mergeHydratedWorkspaceMembership(current, persisted),
        ...createWorkspaceSessionHistories(current, persisted),
        isHydrated: current.isHydrated,
        layout: {
          ...current.layout,
          ...persisted.layout
        },
        nodeOpenStateById: mergeNodeOpenStateById(current.nodeOpenStateById, persisted.nodeOpenStateById),
        nodeViewById: persisted.nodeViewById ?? current.nodeViewById,
        rendererBoundaryKeepNodeIds: persisted.rendererBoundaryKeepNodeIds ?? current.rendererBoundaryKeepNodeIds,
        reviewSession: persisted.reviewSession ?? current.reviewSession,
        ...reviewSessionModePreference,
        untitledSequenceByParent:
          persisted.untitledSequenceByParent ?? current.untitledSequenceByParent
      };
      const nextWorkspaceState: WorkspaceState = {
        ...nextState,
        browseRootNodeId: resolveWorkspaceBrowseRootNodeId({
          browseRootNodeId: persisted.browseRootNodeId ?? current.browseRootNodeId,
          nodesById: nextState.nodesById,
          trashedNodeIds: nextState.trashedNodeIds
        }),
        ...ensureInboxNodeInSnapshot({
          activeNodeId: resolveMergedActiveNodeId(current, nextState),
          nodeOrder: nextState.nodeOrder,
          nodesById: nextState.nodesById,
          trashedNodeIds: nextState.trashedNodeIds
        })
      };
      return withWorkspaceRendererBoundary(publishApplicationHistories({
        ...nextWorkspaceState,
        reviewSession: persisted.reviewSession
          ? reconcileReviewSession(nextWorkspaceState)
          : nextWorkspaceState.reviewSession
      }, current), current);
    },
    onRehydrateStorage: () => (_state: unknown, error?: unknown) => {
      onHydrated(error);
    }
  };
}
