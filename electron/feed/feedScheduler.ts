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
  loadSettings: () => FeedFetchSettings;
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
    : dueFeedSubscriptions(subscriptions, deps.loadSettings(), now);
  if (due.length > 0) await deps.refresh(due.map((subscription) => subscription.id));
}

async function feedSleepMs(deps: FeedSchedulerDeps) {
  const wakeAt = nextFeedWakeAt(await deps.listSubscriptions(), deps.loadSettings());
  return wakeAt === null ? FEED_MAX_SLEEP_MS : wakeAt - deps.clock.now();
}

/**
 * Automatic fetching on the fetcher: optionally once after launch, then each
 * subscription on its own interval. Manual refreshes share the same fetch path.
 */
export function createFeedScheduler(deps: FeedSchedulerDeps) {
  let timer: unknown = null;
  let running = false;
  let stopped = true;
  let launchPending = false;

  const clear = () => {
    if (timer !== null) deps.clock.clearTimeout(timer);
    timer = null;
  };

  const arm = (delayMs: number) => {
    clear();
    if (stopped) return;
    timer = deps.clock.setTimeout(() => {
      timer = null;
      void tick(false);
    }, Math.min(FEED_MAX_SLEEP_MS, Math.max(FEED_MIN_SLEEP_MS, delayMs)));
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

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      if (deps.loadSettings().refreshOnLaunch) {
        clear();
        launchPending = true;
        timer = deps.clock.setTimeout(() => {
          timer = null;
          launchPending = false;
          void tick(true);
        }, FEED_LAUNCH_DELAY_MS);
        return;
      }
      void scheduleNext().catch((error) => deps.onError?.(error));
    },
    /** Settings or subscriptions changed: recompute when to wake next. */
    reschedule() {
      if (stopped || running || launchPending) return;
      void scheduleNext().catch((error) => deps.onError?.(error));
    },
    stop() {
      stopped = true;
      launchPending = false;
      clear();
    }
  };
}
