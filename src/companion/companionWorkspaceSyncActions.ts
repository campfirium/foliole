import type { Dispatch, SetStateAction } from 'react';

import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import { refreshCompanionWorkspaceAfterMutation } from '../shared/platform/companion/companionWorkspaceRepository';
import { hydrateCompanionFolderListSortMemory } from '../shared/platform/companion/settings/companionFolderListSortMemoryStore';
import { getCompanionSyncMutationRevision } from '../shared/platform/companion/sync/mutation/companionSyncMutationRevision';
import type { CompanionDesktopSyncProgress } from '../shared/platform/companionDesktopSyncObjects';
import { createCompanionSyncRunId } from '../shared/platform/companionSyncActivityEvents';
import { loadCompanionSyncNodeConflicts } from '../shared/platform/companionSyncObjects';
import {
  loadCompanionWorkspaceSyncState,
  removeCompanionWorkspaceSyncRememberedTarget,
  saveCompanionSyncOnboardingStatus,
  saveCompanionWorkspaceSyncEndpoint
} from '../shared/platform/companionWorkspaceSync';

import {
  failCompanionManualSyncAction,
  finishCompanionManualSyncAction,
  markCompanionManualSyncActionRunning,
  startCompanionManualSyncAction,
  type CompanionManualSyncAction
} from './companionManualSyncAction';
import { hydrateCompanionReviewSchedulerSettings } from './companionReviewSchedulerSettingsHydration';
import { runCompanionSyncCoordinator } from './companionSyncCoordinator';
import { formatCompanionSyncFailureMessage } from './companionSyncFailureMessage';
import { hydrateCompanionSystemEntryDisplayNames } from './companionSystemEntryDisplayNamesHydration';
import type { CompanionWorkspaceSyncStatus } from './companionWorkspaceSyncFlow';

interface WorkspaceSnapshotActionArgs {
  setError: (message: string | null) => void;
  setSyncConflictCount: (count: number) => void;
  setState: Dispatch<SetStateAction<NativeCompanionWorkspaceSyncState>>;
  setSyncProgress: (progress: CompanionDesktopSyncProgress | null) => void;
  setStatus: (status: CompanionWorkspaceSyncStatus) => void;
  setManualSyncAction?: (action: CompanionManualSyncAction | null) => void;
  state: NativeCompanionWorkspaceSyncState;
}

async function refreshConflictAwareState(args: {
  setSyncConflictCount: (count: number) => void;
  setState: Dispatch<SetStateAction<NativeCompanionWorkspaceSyncState>>;
}) {
  const revision = getCompanionSyncMutationRevision();
  const nextState = await loadCompanionWorkspaceSyncState();
  args.setState(current => revision === getCompanionSyncMutationRevision() ? nextState : current);
  args.setSyncConflictCount((await loadCompanionSyncNodeConflicts()).length);
  await hydrateCompanionReviewSchedulerSettings().catch(() => null);
  await hydrateCompanionSystemEntryDisplayNames().catch(() => null);
  await hydrateCompanionFolderListSortMemory().catch(() => null);
  return nextState;
}

function createPullFromDesktop(args: WorkspaceSnapshotActionArgs) {
  return async function pullFromDesktop(endpointUrl: string) {
    const runId = createCompanionSyncRunId();
    let action = startCompanionManualSyncAction(runId);
    let syncFailure: string | null = null;
    args.setManualSyncAction?.(action);
    try {
      action = markCompanionManualSyncActionRunning(action);
      args.setManualSyncAction?.(action);
      const outcome = await runCompanionSyncCoordinator({
        cancelled: () => false,
        setError: (message) => {
          syncFailure = message;
          args.setError(message);
        },
        setState: args.setState,
        setSyncProgress: args.setSyncProgress,
        setStatus: args.setStatus,
        onRunIdentified: (actualRunId) => {
          if (action.runId === actualRunId) return;
          action = { ...action, runId: actualRunId };
          args.setManualSyncAction?.(action);
        },
        runId,
        state: { ...args.state, endpoint_url: endpointUrl },
        triggerReason: 'manual'
      });
      if (outcome === 'session-ended') {
        args.setManualSyncAction?.(null);
        return;
      }
      if (outcome === 'failed' || outcome === 'skipped') {
        throw new Error(syncFailure ?? 'Manual sync did not complete.');
      }
      await loadCompanionSyncNodeConflicts().then(conflicts => args.setSyncConflictCount(conflicts.length))
        .catch(() => args.setError('sync_display_unavailable'));
      const waiting = outcome === 'pending' || outcome === 'relay-pending';
      args.setManualSyncAction?.(finishCompanionManualSyncAction(action, waiting ? 'pending' : 'completed'));
    } catch (error) {
      args.setStatus('idle');
      args.setSyncProgress(null);
      const failureMessage = formatCompanionSyncFailureMessage(error);
      args.setError(failureMessage);
      args.setManualSyncAction?.(failCompanionManualSyncAction(action, failureMessage));
      throw error;
    }
  };
}

async function refreshAfterMutation(
  args: WorkspaceSnapshotActionArgs,
  previewSnapshot?: NativeCompanionWorkspaceSyncState['workspace_snapshot'],
  contentNodeId?: string
) {
  const previous = contentNodeId ? args.state.workspace_snapshot : previewSnapshot;
  const workspaceSnapshot = await refreshCompanionWorkspaceAfterMutation(previous, contentNodeId);
  args.setState(current => ({ ...current, workspace_snapshot: workspaceSnapshot }));
  return workspaceSnapshot;
}

export function createWorkspaceSnapshotActions(args: WorkspaceSnapshotActionArgs) {
  return {
    pullFromDesktop: createPullFromDesktop(args),
    refreshFromDevice: () => refreshConflictAwareState(args),
    removeRememberedTarget: async (endpointUrl: string) => {
      const nextState = await removeCompanionWorkspaceSyncRememberedTarget(endpointUrl);
      args.setState(current => ({ ...current, ...nextState }));
      return nextState;
    },
    refreshAfterMutation: (previewSnapshot?: NativeCompanionWorkspaceSyncState['workspace_snapshot'], contentNodeId?: string) =>
      refreshAfterMutation(args, previewSnapshot, contentNodeId),
    saveEndpoint: async (endpointUrl: string) => {
      const nextState = await saveCompanionWorkspaceSyncEndpoint(endpointUrl);
      args.setState(current => ({ ...current, ...nextState }));
      return nextState;
    },
    saveSyncOnboardingStatus: async (status: NativeCompanionWorkspaceSyncState['sync_onboarding_status']) => {
      const nextState = await saveCompanionSyncOnboardingStatus(status);
      args.setState(current => ({ ...current, ...nextState }));
      return nextState;
    }
  };
}
