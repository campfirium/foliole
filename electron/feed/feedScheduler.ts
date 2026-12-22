import {
  dueFeedSubscriptions,
  type FeedFetchSettings,
  isFeedSubscriptionBackingOff,
  nextFeedWakeAt
} from '../../lib/core/feed/feedSchedule.js';
import type { FeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';

/** Launch fetches wait a little so they never compete with opening the library. */
export const FEED_LAUNCH_DELAY_MS = 20_000;
/** Wake at least this often, so a computer waking from sleep catches up soon. */
const FEED_MAX_SLEEP_MS = 10 * 60_000;
const FEED_MIN_SLEEP_MS = 5_000;

export interface FeedSchedulerClock {
  clearTimeout: (handle: unknown) => void;
  now: () => number;
  setTimeout: (run: () => void, delayMs: number) => unknown;
}

export interface FeedSchedulerDeps {
  clock: FeedSchedulerClock;
  listSubscriptions: () => Promise<FeedSubscription[]>;
  /** Resolves once the database is free; the scheduler runs between other database owners. */
  loadSettings: () => Promise<FeedFetchSettings>;
  /** Fetches the given subscriptions; resolves once all are stored. */
  refresh: (sourceIds: string[]) => Promise<void>;
  onError?: (error: unknown) => void;
}

/** One pass: after launch every source not backing off, otherwise only the due ones. */
async function refreshDueFeedSubscriptions(deps: FeedSchedulerDeps, launch: boolean) {
  const now = deps.clock.now();
  const subscriptions = await deps.listSubscriptions();
  const due = launch
    ? subscriptions.filter((subscription) => !isFeedSubscriptionBackingOff(subscription, now))
    : dueFeedSubscriptions(subscriptions, await deps.loadSettings(), now);
  if (due.length > 0) await deps.refresh(due.map((subscription) => subscription.id));
}

async function feedSleepMs(deps: FeedSchedulerDeps) {
  const wakeAt = nextFeedWakeAt(await deps.listSubscriptions(), await deps.loadSettings());
  return wakeAt === null ? FEED_MAX_SLEEP_MS : wakeAt - deps.clock.now();
}

/** At most one pending wake: setting a new one drops the previous one. */
function createFeedWakeTimer(clock: FeedSchedulerClock) {
  let timer: unknown = null;
  const clear = () => {
    if (timer !== null) clock.clearTimeout(timer);
    timer = null;
  };
  const set = (run: () => void, delayMs: number) => {
    clear();
    timer = clock.setTimeout(() => {
      timer = null;
      run();
    }, delayMs);
  };
  return { clear, set };
}

/**
 * Automatic fetching on the fetcher: optionally once after launch, then each
 * subscription on its own interval. Manual refreshes share the same fetch path.
 */
export function createFeedScheduler(deps: FeedSchedulerDeps) {
  const timer = createFeedWakeTimer(deps.clock);
  let running = false;
  let stopped = true;
  let launchPending = false;

  const arm = (delayMs: number) => {
    if (stopped) return;
    timer.set(() => void tick(false), Math.min(FEED_MAX_SLEEP_MS, Math.max(FEED_MIN_SLEEP_MS, delayMs)));
  };

  const scheduleNext = async () => arm(await feedSleepMs(deps));

  async function tick(launch: boolean) {
    if (stopped || running) return;
    running = true;
    await refreshDueFeedSubscriptions(deps, launch).catch((error: unknown) => deps.onError?.(error));
    running = false;
    try {
      await scheduleNext();
    } catch (error) {
      deps.onError?.(error);
      arm(FEED_MAX_SLEEP_MS);
    }
  }

  /** A failed first read still leaves a timer, so automatic fetching never stops for the session. */
  async function begin() {
    const { refreshOnLaunch } = await deps.loadSettings();
    if (stopped) return;
    if (!refreshOnLaunch) {
      launchPending = false;
      await scheduleNext();
      return;
    }
    timer.set(() => {
      launchPending = false;
      void tick(true);
    }, FEED_LAUNCH_DELAY_MS);
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      launchPending = true;
      void begin().catch((error: unknown) => {
        deps.onError?.(error);
        launchPending = false;
        arm(FEED_MAX_SLEEP_MS);
      });
    },
    /** Settings or subscriptions changed: recompute when to wake next. */
    reschedule() {
      if (stopped || running || launchPending) return;
      void scheduleNext().catch((error) => deps.onError?.(error));
    },
    stop() {
      stopped = true;
      launchPending = false;
      timer.clear();
    }
  };
}
