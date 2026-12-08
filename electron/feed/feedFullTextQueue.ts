/** Full-text page requests: one site at a time, spaced out, a few sites in parallel. */
export const FEED_FULL_TEXT_MAX_PARALLEL = 3;
export const FEED_FULL_TEXT_SITE_GAP_MS = 10_000;
export const FEED_FULL_TEXT_SITE_JITTER_MS = 5_000;
const FEED_FULL_TEXT_MAX_RATE_LIMIT_DELAY_MS = 60 * 60 * 1000;
/** A rate-limited request is tried this many times in all before giving up. */
const FEED_FULL_TEXT_ATTEMPTS = 3;

export type FeedFullTextRunOutcome<R> =
  | { kind: 'done'; result: R }
  /** HTTP 429: wait for the site before asking again. */
  | { kind: 'rate-limited'; result: R; retryAfterMs: number | null };

export interface FeedFullTextJob {
  host: string;
  itemId: string;
  /** Asked for by the user: goes ahead of automatic requests, still spaced from the last request to its site. */
  manual: boolean;
}

export interface FeedFullTextQueueDeps<R> {
  clock: {
    clearTimeout: (handle: unknown) => void;
    now: () => number;
    setTimeout: (run: () => void, delayMs: number) => unknown;
  };
  random?: () => number;
  run: (job: FeedFullTextJob) => Promise<FeedFullTextRunOutcome<R>>;
}

interface Entry<R> extends FeedFullTextJob {
  attempts: number;
  promise: Promise<R>;
  reject: (error: unknown) => void;
  resolve: (result: R) => void;
}

export function createFeedFullTextQueue<R>(deps: FeedFullTextQueueDeps<R>) {
  const random = deps.random ?? Math.random;
  const pending: Entry<R>[] = [];
  const running = new Map<string, Entry<R>>();
  const busyHosts = new Set<string>();
  const hostReadyAt = new Map<string, number>();
  const hostStrikes = new Map<string, number>();
  let timer: unknown = null;

  const insert = (entry: Entry<R>) => {
    if (!entry.manual) {
      pending.push(entry);
      return;
    }
    const firstAutomatic = pending.findIndex((queued) => !queued.manual);
    pending.splice(firstAutomatic === -1 ? pending.length : firstAutomatic, 0, entry);
  };

  const finish = (entry: Entry<R>, outcome: FeedFullTextRunOutcome<R> | null, error: unknown) => {
    running.delete(entry.itemId);
    busyHosts.delete(entry.host);
    const now = deps.clock.now();
    if (outcome?.kind === 'rate-limited') {
      const strikes = (hostStrikes.get(entry.host) ?? 0) + 1;
      hostStrikes.set(entry.host, strikes);
      const backoff = Math.min(FEED_FULL_TEXT_SITE_GAP_MS * 2 ** strikes, FEED_FULL_TEXT_MAX_RATE_LIMIT_DELAY_MS);
      hostReadyAt.set(entry.host, now + Math.max(backoff, outcome.retryAfterMs ?? 0));
      if (entry.attempts < FEED_FULL_TEXT_ATTEMPTS) {
        // Back at the front of the line; the site's wait keeps it from running early.
        pending.unshift(entry);
        pump();
        return;
      }
      entry.resolve(outcome.result);
    } else {
      hostStrikes.delete(entry.host);
      hostReadyAt.set(entry.host, now + FEED_FULL_TEXT_SITE_GAP_MS + Math.floor(random() * FEED_FULL_TEXT_SITE_JITTER_MS));
      if (outcome) entry.resolve(outcome.result);
      else entry.reject(error);
    }
    pump();
  };

  const start = (entry: Entry<R>) => {
    entry.attempts += 1;
    running.set(entry.itemId, entry);
    busyHosts.add(entry.host);
    deps.run({ host: entry.host, itemId: entry.itemId, manual: entry.manual })
      .then((outcome) => finish(entry, outcome, null), (error: unknown) => finish(entry, null, error));
  };

  function pump() {
    if (timer !== null) {
      deps.clock.clearTimeout(timer);
      timer = null;
    }
    const now = deps.clock.now();
    let wakeAt = Infinity;
    for (let index = 0; index < pending.length && running.size < FEED_FULL_TEXT_MAX_PARALLEL;) {
      const entry = pending[index]!;
      const readyAt = hostReadyAt.get(entry.host) ?? 0;
      if (busyHosts.has(entry.host)) {
        index += 1;
      } else if (readyAt > now) {
        wakeAt = Math.min(wakeAt, readyAt);
        index += 1;
      } else {
        pending.splice(index, 1);
        start(entry);
      }
    }
    if (wakeAt !== Infinity && running.size < FEED_FULL_TEXT_MAX_PARALLEL) {
      timer = deps.clock.setTimeout(() => {
        timer = null;
        pump();
      }, wakeAt - now);
    }
  }

  /** Queues a post; asking again for one already waiting or running joins that request. */
  function enqueue(job: FeedFullTextJob): Promise<R> {
    const existing = running.get(job.itemId) ?? pending.find((entry) => entry.itemId === job.itemId);
    if (existing) {
      if (job.manual && !existing.manual && !running.has(job.itemId)) {
        pending.splice(pending.indexOf(existing), 1);
        existing.manual = true;
        insert(existing);
        pump();
      }
      return existing.promise;
    }
    let resolve!: (result: R) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<R>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    insert({ ...job, attempts: 0, promise, reject, resolve });
    pump();
    return promise;
  }

  return {
    enqueue,
    pendingCount: () => pending.length,
    runningCount: () => running.size
  };
}
