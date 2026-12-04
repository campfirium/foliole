const STARTUP_DELAY_MS = 20_000;
/** Departed devices expire by the clock; no event says their time is up. */
const RETIREMENT_CHECK_MS = 15 * 60_000;

export interface ExternalSearchBackgroundScheduleArgs {
  forgetExpiredFolders: () => Promise<void>;
  watch: {
    isActive(): boolean;
    reconcile(): Promise<void>;
    stop(): Promise<void>;
    sync(): Promise<void>;
  };
}

/**
 * Starts following the external folders shortly after launch, checks them again after sleep, and keeps
 * retiring the folders of departed devices.
 */
export function createExternalSearchBackgroundSchedule(args: ExternalSearchBackgroundScheduleArgs) {
  let startupTimer: ReturnType<typeof setTimeout> | null = null;
  let retirementTimer: ReturnType<typeof setInterval> | null = null;
  let following = false;
  let paused = false;

  const retire = () => args.forgetExpiredFolders()
    .catch((error) => console.error('[external-search] departed folder cleanup failed', error));
  const reconcile = () => {
    if (following && !paused) void args.watch.reconcile();
  };
  function clearTimers() {
    if (startupTimer) clearTimeout(startupTimer);
    if (retirementTimer) clearInterval(retirementTimer);
    startupTimer = null;
    retirementTimer = null;
  }
  function begin() {
    startupTimer = null;
    following = true;
    void retire().then(reconcile);
  }

  return {
    start() {
      if (startupTimer || retirementTimer) return;
      startupTimer = setTimeout(begin, STARTUP_DELAY_MS);
      retirementTimer = setInterval(() => { void retire(); }, RETIREMENT_CHECK_MS);
    },
    systemResumed() {
      void retire().then(reconcile);
    },
    async foldersChanged() {
      if (args.watch.isActive()) await args.watch.sync();
    },
    /** Releases the folders while the library moves. */
    async pause() {
      paused = true;
      await args.watch.stop();
    },
    resume() {
      if (!paused) return;
      paused = false;
      reconcile();
    },
    stop() {
      clearTimers();
      following = false;
      void args.watch.stop();
    }
  };
}
