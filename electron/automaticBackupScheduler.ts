import { app, powerMonitor, type App, type PowerMonitor } from 'electron';

import type { NativeBackupRetentionTier } from '../lib/platform/nativeUtilityContract.js';

import { reconcileAutomaticDatabaseBackups } from './database/backupRestore.js';
import { finestEnabledFrequency, nextFrequencyBucketStart } from './database/backupRetentionPolicy.js';
import { loadBackupSettings } from './database/backupSettings.js';
import { registerDatabaseConnectionReady, runWithDatabaseConnectionOwner } from './database/connection.js';
import { submitDesktopOperation } from './desktopOperations.js';

const BOUNDARY_MARGIN_MS = 1_000;
const MAX_TIMEOUT_MS = 2_147_483_647;
const RETRY_DELAYS_MS = [1, 5, 15, 60].map((minutes) => minutes * 60_000);

interface AutomaticBackupSchedulerArgs {
  appRef?: Pick<App, 'on'>;
  loadCadence?: () => Promise<NativeBackupRetentionTier | null>;
  powerMonitorRef?: Pick<PowerMonitor, 'on'>;
  reconcile?: () => Promise<void>;
  registerConnectionReady?: (callback: () => void) => void;
}

/** A single re-armable alarm; long waits are split to stay within the setTimeout limit. */
function createAlarm(ring: () => void) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const clear = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  const armAt = (target: number) => {
    clear();
    timer = setTimeout(() => {
      timer = null;
      if (Date.now() < target) armAt(target);
      else ring();
    }, Math.min(Math.max(target - Date.now(), 0), MAX_TIMEOUT_MS));
  };
  return { armAt, clear };
}

function createReconcileLoop(
  reconcile: () => Promise<void>,
  loadCadence: () => Promise<NativeBackupRetentionTier | null>
) {
  let failureCount = 0;
  let lastCadence: NativeBackupRetentionTier | null = 'hourly';
  let rerunRequested = false;
  let running = false;
  let stopped = false;
  const alarm = createAlarm(() => void run());

  const readCadence = async () => {
    try {
      lastCadence = await loadCadence();
    } catch (error) {
      console.error('[backup] could not read the automatic backup cadence', error);
    }
    return lastCadence;
  };

  const scheduleNext = (succeeded: boolean, startedAt: number, cadence: NativeBackupRetentionTier | null) => {
    if (succeeded) failureCount = 0;
    else {
      const retryDelay = RETRY_DELAYS_MS[failureCount];
      failureCount += 1;
      if (retryDelay !== undefined) return alarm.armAt(Date.now() + retryDelay);
      // The next bucket gets its own set of retries.
      failureCount = 0;
    }
    // Measured from the start so a boundary crossed during the run is not skipped.
    if (cadence) alarm.armAt(nextFrequencyBucketStart(new Date(startedAt), cadence) + BOUNDARY_MARGIN_MS);
  };

  async function run() {
    if (stopped) return;
    if (running) {
      rerunRequested = true;
      return;
    }
    running = true;
    alarm.clear();
    const startedAt = Date.now();
    // Deferred so a request made inside database initialization never runs work re-entrantly.
    const succeeded = await Promise.resolve().then(reconcile).then(() => true, () => false);
    const cadence = stopped ? null : await readCadence();
    running = false;
    if (stopped) return;
    if (!rerunRequested) return scheduleNext(succeeded, startedAt, cadence);
    rerunRequested = false;
    await run();
  }

  return {
    request() {
      failureCount = 0;
      void run();
    },
    stop() {
      stopped = true;
      alarm.clear();
    }
  };
}

export function createAutomaticBackupScheduler(args: AutomaticBackupSchedulerArgs = {}) {
  const appRef = args.appRef ?? app;
  const powerMonitorRef = args.powerMonitorRef ?? powerMonitor;
  const registerConnectionReady = args.registerConnectionReady ?? registerDatabaseConnectionReady;
  const loop = createReconcileLoop(
    args.reconcile ?? submitAutomaticBackupReconcile,
    args.loadCadence ?? loadAutomaticBackupCadence
  );
  let started = false;
  const requestReconcile = () => {
    if (started) loop.request();
  };

  return {
    requestReconcile,
    start() {
      if (started) return;
      started = true;
      powerMonitorRef.on('resume', requestReconcile);
      registerConnectionReady(requestReconcile);
      appRef.on('will-quit', () => loop.stop());
      requestReconcile();
    }
  };
}

async function submitAutomaticBackupReconcile() {
  let completed = false;
  const handle = submitDesktopOperation('automatic-backup', {
    failureLabel: '[backup] automatic backup reconcile failed',
    run: async () => {
      await reconcileAutomaticDatabaseBackups();
      completed = true;
    }
  });
  await handle.promise;
  // Library maintenance resolves cancelled tasks without running them.
  if (!completed) throw new Error('automatic backup reconcile was cancelled');
}

function loadAutomaticBackupCadence() {
  return runWithDatabaseConnectionOwner(() => finestEnabledFrequency(loadBackupSettings()));
}

let activeScheduler: ReturnType<typeof createAutomaticBackupScheduler> | null = null;

export function startAutomaticBackupScheduler() {
  if (activeScheduler) return;
  activeScheduler = createAutomaticBackupScheduler();
  activeScheduler.start();
}

export function requestAutomaticBackupReconcile() {
  activeScheduler?.requestReconcile();
}
