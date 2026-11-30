import type { Dispatch, SetStateAction } from 'react';

import type { NativeCompanionWorkspaceSyncState } from '../../lib/platform/nativeCompanionSyncContract';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform';
import type { SyncTriggerReason } from '../../lib/platform/syncTriggerContract';
import { holdCompanionSyncAppliedRefresh } from '../shared/platform/companion/companionWorkspaceSnapshotStore';
import { loadCompanionWebDavRelay } from '../shared/platform/companion/sync/companionWebDavRelayStore';
import {
  syncCompanionObjectsFromDesktop,
  type CompanionDesktopSyncOptions,
  type CompanionDesktopSyncProgress
} from '../shared/platform/companionDesktopSyncObjects';
import {
  statusForSyncRunResult
} from '../shared/platform/companionSyncActivityEvents';
import {
  resolveReachableCompanionWorkspaceSyncEndpoints
} from '../shared/platform/companionWorkspaceSync';

import type { ForegroundAutoSyncOutcome } from './companionForegroundSyncRunner';
import { scheduleCompanionMobilePeerSync } from './companionMobilePeerSync';
import { writeCompanionSyncActivity } from './companionSyncActivityWrite';
import {
  hasFastRetryWork,
  hasRetryWork,
  resolveCompanionSyncContinuationMode,
  type CompanionSyncContinuationMode
} from './companionSyncContinuation';
import { refreshCompanionSyncDisplay } from './companionSyncDisplayRefresh';
import { describeCompanionSyncPassResult } from './companionSyncPassResult';
import {
  buildRemainingSyncProgress,
  shouldClearCompanionSyncProgress
} from './companionSyncProgressVisibility';
import { loadActiveCompanionSyncRun } from './companionSyncRunOwner';
import { buildCompanionSyncRunSummary } from './companionSyncRunSummary';
import { tryForegroundAutoSyncTarget } from './companionSyncTargetFlow';
import { tryCompanionWebDavRelay } from './companionWebDavRelay';
import { resolveCompanionSyncDiscoveryHint } from './companionWorkspaceSyncEndpoint';

export type CompanionWorkspaceSyncStatus = 'idle' | 'loading' | 'syncing';
export type { ForegroundAutoSyncOutcome } from './companionForegroundSyncRunner';

export interface RunCompanionStreamSyncArgs {
  confirmDatabase?(): Promise<void>;
  setError?(message: string | null): void;
  deferAfterRelease?(work: () => void): void;
  isManualRequested?(): boolean;
  cancelled: () => boolean;
  signal?: AbortSignal;
  endpointUrl: string;
  framedPeer?: NonNullable<CompanionDesktopSyncOptions['framedPeer']>;
  runId: string;
  restoreId?: string;
  startedAt: string;
  setState: Dispatch<SetStateAction<NativeCompanionWorkspaceSyncState>>;
  setSyncProgress(progress: CompanionDesktopSyncProgress | null): void;
  setStatus(status: CompanionWorkspaceSyncStatus): void;
  continuationMode?: CompanionSyncContinuationMode;
  onContinuationModeChange?(mode: CompanionSyncContinuationMode): void;
  workspaceSnapshot: NativeCompanionWorkspaceSyncState['workspace_snapshot'];
  triggerReason: SyncTriggerReason;
}

export interface TryForegroundAutoSyncArgs {
  discoverMobilePeers?: boolean;
  scheduledWebDav?: boolean;
  foregroundWebDavReceive?: true;
  onRetryableWebDavFailure?(error: Error): void;
  triggeredAt?: string;
  cancelled: () => boolean;
  signal?: AbortSignal;
  setError(error: string | null): void;
  setState: Dispatch<SetStateAction<NativeCompanionWorkspaceSyncState>>;
  setSyncProgress(progress: CompanionDesktopSyncProgress | null): void;
  setStatus(status: CompanionWorkspaceSyncStatus): void;
  continuationMode?: CompanionSyncContinuationMode;
  onContinuationModeChange?(mode: CompanionSyncContinuationMode): void;
  onRunIdentified?(runId: string, mode: 'joined' | 'owned'): void;
  runId?: string;
  state: NativeCompanionWorkspaceSyncState;
  triggerReason?: SyncTriggerReason;
}

function applyRemainingProgress(args: {
  result: Awaited<ReturnType<typeof syncCompanionObjectsFromDesktop>>;
  setSyncProgress(progress: CompanionDesktopSyncProgress | null): void;
}) {
  const remainingProgress = buildRemainingSyncProgress(args.result);
  if (remainingProgress) {
    args.setSyncProgress(remainingProgress);
  } else if (shouldClearCompanionSyncProgress(args.result)) {
    args.setSyncProgress(null);
  }
}

export async function runCompanionStreamSync(args: RunCompanionStreamSyncArgs) {
  let receivedChanges = false;
  const refresh = () => { void refreshCompanionSyncDisplay(args).catch(() => args.setError?.('sync_display_unavailable')); };
  const releaseAppliedRefresh = holdCompanionSyncAppliedRefresh();
  const result = await syncCompanionObjectsFromDesktop(args.endpointUrl, {
    ...(args.framedPeer ? { framedPeer: args.framedPeer } : {}),
    ...(args.restoreId ? { restoreId: args.restoreId } : {}),
    runId: args.runId,
    ...(args.signal ? { signal: args.signal } : {}),
    waitForInbound: () => args.triggerReason === 'manual' || args.isManualRequested?.() === true,
    onProgress: args.setSyncProgress,
    onStructureSynced: facts => {
      receivedChanges ||= facts.workspaceChanged;
      releaseAppliedRefresh();
      if (facts.workspaceChanged) refresh();
    },
    onDatabaseConfirmed: async confirmedAt => {
      if (args.cancelled()) throw new Error('sync_session_cancelled');
      args.setState(current => ({ ...current, last_synced_at: confirmedAt }));
      await args.confirmDatabase?.();
    },
    resourcesOnly: args.continuationMode === 'resources-only'
  }).finally(() => {
    releaseAppliedRefresh();
    if (receivedChanges) {
      if (args.deferAfterRelease) args.deferAfterRelease(refresh);
      else refresh();
    }
  });
  if (args.cancelled()) {
    return;
  }
  if (result.databaseConfirmedAt) args.setState(current => ({ ...current, last_synced_at: result.databaseConfirmedAt! }));
  if (result.syncMetadataUnavailable) args.setError?.('sync_activity_unavailable');
  const passResult = describeCompanionSyncPassResult(result);
  const occurredAt = new Date().toISOString();
  const completedState = await writeCompanionSyncActivity({
    endpointUrl: args.endpointUrl,
    kind: 'run_finished',
    message: passResult.message,
    occurredAt,
    result: passResult.result,
    runId: args.runId,
    startedAt: args.startedAt,
    status: statusForSyncRunResult(passResult.result),
    summary: buildCompanionSyncRunSummary({ occurredAt, result, startedAt: args.startedAt }),
    triggerReason: args.triggerReason
  }, message => args.setError?.(message));
  if (completedState) args.setState(current => ({ ...current, ...completedState }));
  applyRemainingProgress({ result, setSyncProgress: args.setSyncProgress });
  args.onContinuationModeChange?.(resolveCompanionSyncContinuationMode(result));
  if (passResult.outcome === 'skipped' && hasRetryWork(result)) {
    return hasFastRetryWork(result) ? 'backlog' : 'pending';
  }
  return passResult.outcome;
}

function combineForegroundSyncOutcomes(outcomes: ForegroundAutoSyncOutcome[]) {
  if (outcomes.includes('failed')) return 'failed';
  if (outcomes.includes('pending')) return 'pending';
  if (outcomes.includes('relay-pending')) return 'relay-pending';
  if (outcomes.includes('session-ended')) return 'session-ended';
  if (outcomes.includes('backlog')) return 'backlog';
  if (outcomes.includes('completed')) return 'completed';
  return 'skipped';
}

function resetSharedContinuation(args: TryForegroundAutoSyncArgs) {
  const targetArgs = { ...args };
  delete targetArgs.continuationMode;
  delete targetArgs.onContinuationModeChange;
  return targetArgs;
}

export async function tryForegroundAutoSync(
  args: TryForegroundAutoSyncArgs,
  resolveTargets = resolveReachableCompanionWorkspaceSyncEndpoints
): Promise<ForegroundAutoSyncOutcome> {
  if (args.scheduledWebDav && (args.cancelled() || !await (args.foregroundWebDavReceive ? loadCompanionWebDavRelay(true, true) : loadCompanionWebDavRelay(true)) || args.cancelled())) return 'skipped';
  const triggeredAt = args.triggeredAt ?? new Date().toISOString();
  const storedEndpointUrl = resolveCompanionSyncDiscoveryHint(args.state);
  if (!storedEndpointUrl) return args.scheduledWebDav ? await tryCompanionWebDavRelay(args) ?? 'skipped' : 'skipped';
  let targets;
  let reusedSession = false;
  let shortenedDiscovery = false;
  let alone = false;
  try {
    targets = await resolveTargets(storedEndpointUrl, {
      ...(args.signal ? { signal: args.signal } : {}),
      allowWhileNotParticipating: args.triggerReason === 'manual',
      manual: args.triggerReason === 'manual',
      onNoOtherMembers: () => { alone = true; },
      onSessionReused: () => { reusedSession = true; },
      onDiscoveryShortened: () => { shortenedDiscovery = true; }
    });
  } catch (error) {
    if (args.cancelled()) return 'skipped';
    if (error instanceof Error && error.message === 'discovery_no_devices') {
      const relayed = await tryCompanionWebDavRelay(args);
      if (relayed) return relayed;
      if (args.scheduledWebDav) return 'skipped';
    }
    args.setError(error instanceof Error ? error.message : 'discovery_no_devices');
    if (!loadActiveCompanionSyncRun()) args.setStatus('idle');
    return 'failed';
  }
  // With nobody else in the group a manual round ends quietly instead of reporting a failure.
  if (alone && args.triggerReason === 'manual') {
    if (!loadActiveCompanionSyncRun()) args.setStatus('idle');
    return 'session-ended';
  }
  const mobilePeers = targets.filter(target => isMobileSyncPlatform(target.platform ?? ''));
  const foregroundTargets = targets.filter(target => !mobilePeers.includes(target));
  const outcomes: ForegroundAutoSyncOutcome[] = [];
  try {
    for (const target of foregroundTargets.length ? foregroundTargets : targets) {
      if (args.cancelled()) break;
      const targetArgs = targets.length > 1 ? resetSharedContinuation(args) : args;
      outcomes.push(await tryForegroundAutoSyncTarget(
        { ...targetArgs, triggeredAt }, target, runCompanionStreamSync
      ));
    }
    if (foregroundTargets.length && mobilePeers.length && !shortenedDiscovery) {
      scheduleCompanionMobilePeerSync(storedEndpointUrl, args, runCompanionStreamSync, mobilePeers);
    }
    if ((reusedSession || (shortenedDiscovery && foregroundTargets.length > 0)) && !args.cancelled() && (args.discoverMobilePeers || args.triggerReason === 'manual')) {
      scheduleCompanionMobilePeerSync(storedEndpointUrl, args, runCompanionStreamSync);
    }
    return combineForegroundSyncOutcomes(outcomes);
  } finally {
    if (!loadActiveCompanionSyncRun()) args.setStatus('idle');
  }
}
