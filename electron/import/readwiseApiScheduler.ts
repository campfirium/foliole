import { workspaceRefreshScopeHasChanges } from '../../lib/core/database/workspaceSnapshotRefresh.js';
import type { ReadwiseSyncFrequency } from '../../lib/core/import/readwiseReaderSettings.js';
import type { NativeReadwiseApiScheduleStatus } from '../../lib/platform/nativeReadwiseApiImportContract.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { isReadwiseApiMigrationPending } from '../database/readwiseApiCandidateRun.js';
import { loadReadwiseApiCandidateProgress } from '../database/readwiseApiCandidateStage.js';
import { loadReadwiseApiCompletedThrough } from '../database/readwiseApiImportState.js';
import { loadReadwiseHostAssignment } from '../database/readwiseHostAssignment.js';
import { loadReadwiseRemoteSource } from '../database/readwiseRemoteIdentity.js';
import { loadReadwiseSourceCutover } from '../database/readwiseSourceCutover.js';
import { loadReadwiseSourceModeState } from '../database/readwiseSourceMode.js';
import { submitDesktopOperation } from '../desktopOperations.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';

import { loadImportManagerSettings } from './importManagerSettings.js';
import { isStoredReadwiseApiConnectionReady } from './readwiseApiConnectionState.js';
import { cancelReadwiseApiImport, runReadwiseApiImport } from './readwiseApiImportRun.js';
import {
  isReadwiseApiTrackedRunActive,
  loadReadwiseApiScheduleState,
  queueReadwiseApiTrackedRun,
  recoverInterruptedReadwiseApiRun,
  saveReadwiseApiNextRun
} from './readwiseApiScheduleState.js';
import { buildReadwiseApiTaskSnapshot } from './readwiseApiTaskSnapshot.js';

const INTERVAL_MS: Record<ReadwiseSyncFrequency, number> = {
  daily: 86_400_000,
  every_12_hours: 43_200_000,
  hourly: 3_600_000,
  weekly: 604_800_000
};

interface SchedulerDependencies {
  cancelImport: typeof cancelReadwiseApiImport;
  clearTimeout: (timer: ReturnType<typeof setTimeout>) => void;
  loadConnectionReady: typeof isStoredReadwiseApiConnectionReady;
  loadCompletedThrough: typeof loadReadwiseApiCompletedThrough;
  loadCandidateProgress: typeof loadReadwiseApiCandidateProgress;
  loadCutover: typeof loadReadwiseSourceCutover;
  loadHostAssignment: typeof loadReadwiseHostAssignment;
  loadMigrationPending: typeof isReadwiseApiMigrationPending;
  loadScheduleState: typeof loadReadwiseApiScheduleState;
  loadSettings: typeof loadImportManagerSettings;
  loadSourceMode: typeof loadReadwiseSourceModeState;
  loadSource: typeof loadReadwiseRemoteSource;
  now: () => number;
  notifyChanged: typeof notifyWorkspaceContentChanged;
  queueRun: typeof queueReadwiseApiTrackedRun;
  recoverRun: typeof recoverInterruptedReadwiseApiRun;
  runImport: typeof runReadwiseApiImport;
  setTimeout: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  saveNextRun: typeof saveReadwiseApiNextRun;
  trackedRunActive: typeof isReadwiseApiTrackedRunActive;
}

type Eligibility = ReturnType<typeof resolveEligibility>;

export function createReadwiseApiScheduler(dependencies: SchedulerDependencies) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let generation = 0;
  let lastSignature: string | null = null;
  function stop() {
    generation += 1;
    if (timer !== null) dependencies.clearTimeout(timer);
    timer = null;
  }

  function refresh(startup = false) {
    stop();
    if (startup) recoverStartupRun(dependencies);
    const eligibility = resolveEligibility(dependencies);
    const signature = eligibilitySignature(eligibility); if (lastSignature && lastSignature !== signature) dependencies.cancelImport();
    lastSignature = signature;
    if (eligibility.status !== 'ready') return;
    if (eligibility.migration) return schedule(eligibility, 0, startup ? 'startup' : 'scheduled');
    const state = dependencies.loadScheduleState(eligibility.connectionRef);
    const candidateProgress = dependencies.loadCandidateProgress(eligibility.connectionRef);
    if (!eligibility.completedThrough && state.lifecycle?.status === 'interrupted'
      && candidateProgress.totalCount === 0) return;
    const base = eligibility.completedThrough
      ? state.lastResult?.completed_at ?? eligibility.completedThrough
      : startup ? null : state.lastResult?.completed_at ?? null;
    const nextAt = base
      ? Date.parse(base) + INTERVAL_MS[eligibility.frequency]
      : dependencies.now();
    const delay = Math.max(0, nextAt - dependencies.now());
    const queuedAt = new Date(nextAt).toISOString();
    dependencies.saveNextRun(eligibility.connectionRef, queuedAt);
    dependencies.queueRun({
      connectionRef: eligibility.connectionRef,
      kind: eligibility.completedThrough ? 'routine' : 'initial',
      queuedAt,
      trigger: startup && delay === 0 ? 'startup' : 'scheduled'
    });
    schedule(eligibility, delay, startup && delay === 0 ? 'startup' : 'scheduled');
  }

  function schedule(
    eligibility: Extract<Eligibility, { status: 'ready' }>,
    delay: number,
    trigger: 'scheduled' | 'startup'
  ) {
    const scheduledGeneration = generation;
    timer = dependencies.setTimeout(() => {
      timer = null;
      const isCurrent = () => scheduledGeneration === generation;
      void runScheduledImport(dependencies, { eligibility, isCurrent, refresh: () => refresh(false), trigger })
        .catch((error) => console.error('[readwise-api] automatic schedule failed', error));
    }, delay);
  }

  function loadStatus(): NativeReadwiseApiScheduleStatus {
    return buildScheduleStatus(dependencies);
  }

  return { loadStatus, refresh, stop };
}

// Timers fire outside any command, so every database step here waits its turn.
async function runScheduledImport(dependencies: SchedulerDependencies, run: {
  eligibility: Extract<Eligibility, { status: 'ready' }>;
  isCurrent: () => boolean;
  refresh: () => void;
  trigger: 'scheduled' | 'startup';
}) {
  const due = await runWithDatabaseConnectionOwner(() => run.isCurrent()
    && sameEligibility(run.eligibility, resolveEligibility(dependencies)));
  if (!due) return;
  try {
    notifyImportedWorkspace(dependencies, await dependencies.runImport({ trigger: run.trigger }));
  } catch {
    // The run records and reports its own failure.
  }
  await runWithDatabaseConnectionOwner(() => {
    if (run.isCurrent()) run.refresh();
  });
}

function notifyImportedWorkspace(dependencies: SchedulerDependencies,
  result: Awaited<ReturnType<typeof runReadwiseApiImport>>) {
  if ((result.imported_count ?? result.committed_count ?? 0) > 0
    || (result.workspace_scope && workspaceRefreshScopeHasChanges(result.workspace_scope))) {
    dependencies.notifyChanged(null, { workspaceScope: result.workspace_scope ?? { kind: 'full' },
      ...(result.library_scope ? { libraryScope: result.library_scope } : {}) });
  }
}

function recoverStartupRun(dependencies: SchedulerDependencies) {
  const source = dependencies.loadSource();
  if (source) dependencies.recoverRun(source.connectionRef);
}

function buildScheduleStatus(dependencies: SchedulerDependencies): NativeReadwiseApiScheduleStatus {
  const eligibility = resolveEligibility(dependencies);
  const connectionRef = dependencies.loadSource()?.connectionRef
    ?? ('connectionRef' in eligibility ? eligibility.connectionRef : null);
  const state = connectionRef ? dependencies.loadScheduleState(connectionRef) : null;
  return buildReadwiseApiTaskSnapshot({
    candidateProgress: connectionRef ? dependencies.loadCandidateProgress(connectionRef) : null,
    completedThrough: connectionRef ? dependencies.loadCompletedThrough(connectionRef) : null,
    cutover: dependencies.loadCutover(),
    eligibility: eligibility.status,
    initialProgress: state?.initialProgress ?? null,
    lastResult: state?.lastResult ?? null,
    lifecycle: state?.lifecycle ?? null,
    migrationPending: connectionRef ? dependencies.loadMigrationPending(connectionRef) : false,
    nextRunAt: state?.nextRunAt ?? null,
    workerOwned: connectionRef ? dependencies.trackedRunActive(connectionRef) : false
  });
}

function resolveEligibility(dependencies: SchedulerDependencies) {
  const settings = dependencies.loadSettings();
  const sourceMode = dependencies.loadSourceMode();
  const cutover = dependencies.loadCutover();
  const migration = cutover?.status === 'migration-in-progress';
  if (migration && cutover.version === 2 && cutover.errorReason) {
    return { status: 'source_mode_mismatch' as const };
  }
  if (!migration && (sourceMode.conflictReasons.length > 0 || settings.readwiseSourceMode !== 'api')) {
    return { status: 'source_mode_mismatch' as const };
  }
  const assignment = dependencies.loadHostAssignment();
  if (!assignment.is_active) return { status: 'inactive_host' as const };
  const source = dependencies.loadSource();
  if (!source) return { status: 'connection_required' as const };
  if (!dependencies.loadConnectionReady()) {
    return { connectionRef: source.connectionRef, status: 'connection_required' as const };
  }
  const completedThrough = dependencies.loadCompletedThrough(source.connectionRef);
  return {
    activeHost: assignment.current_host_name,
    completedThrough,
    connectionRef: source.connectionRef,
    frequency: settings.readwiseReaderConfig.syncFrequency,
    migration,
    status: 'ready' as const
  };
}

function eligibilitySignature(eligibility: Eligibility) {
  return eligibility.status === 'ready'
    ? `${eligibility.status}:${eligibility.activeHost}:${eligibility.connectionRef}:${eligibility.migration}`
    : eligibility.status;
}

function sameEligibility(previous: Extract<Eligibility, { status: 'ready' }>, current: Eligibility) {
  return current.status === 'ready'
    && previous.activeHost === current.activeHost
    && previous.connectionRef === current.connectionRef;
}

const scheduler = createReadwiseApiScheduler({
  cancelImport: cancelReadwiseApiImport,
  clearTimeout,
  loadConnectionReady: isStoredReadwiseApiConnectionReady,
  loadCandidateProgress: loadReadwiseApiCandidateProgress,
  loadCompletedThrough: loadReadwiseApiCompletedThrough,
  loadCutover: loadReadwiseSourceCutover,
  loadHostAssignment: loadReadwiseHostAssignment,
  loadMigrationPending: isReadwiseApiMigrationPending,
  loadScheduleState: loadReadwiseApiScheduleState,
  loadSettings: loadImportManagerSettings,
  loadSourceMode: loadReadwiseSourceModeState,
  loadSource: loadReadwiseRemoteSource,
  now: Date.now,
  notifyChanged: notifyWorkspaceContentChanged,
  queueRun: queueReadwiseApiTrackedRun,
  recoverRun: recoverInterruptedReadwiseApiRun,
  runImport: async (args) => await submitDesktopOperation('readwise-api-import', {
    failureLabel: '[readwise-api] automatic import failed',
    run: () => runReadwiseApiImport(args)
  }).promise as Awaited<ReturnType<typeof runReadwiseApiImport>>,
  saveNextRun: saveReadwiseApiNextRun,
  setTimeout,
  trackedRunActive: isReadwiseApiTrackedRunActive
});

export const loadReadwiseApiScheduleStatus = scheduler.loadStatus;
// Commands that run outside the database owner call this too, so it waits its turn.
export const refreshReadwiseApiScheduler = () => runWithDatabaseConnectionOwner(() => scheduler.refresh());
export const startReadwiseApiScheduler = () => runWithDatabaseConnectionOwner(() => scheduler.refresh(true));
export const stopReadwiseApiScheduler = scheduler.stop;
