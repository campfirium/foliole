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

class FeedFullTextQueue<R> {
  private readonly random: () => number;
  private readonly pending: Entry<R>[] = [];
  private readonly running = new Map<string, Entry<R>>();
  private readonly busyHosts = new Set<string>();
  private readonly hostReadyAt = new Map<string, number>();
  private readonly hostStrikes = new Map<string, number>();
  private timer: unknown = null;

  constructor(private readonly deps: FeedFullTextQueueDeps<R>) {
    this.random = deps.random ?? Math.random;
  }

  private insert(entry: Entry<R>) {
    if (!entry.manual) {
      this.pending.push(entry);
      return;
    }
    const firstAutomatic = this.pending.findIndex(queued => !queued.manual);
    this.pending.splice(firstAutomatic === -1 ? this.pending.length : firstAutomatic, 0, entry);
  }

  private finish(entry: Entry<R>, outcome: FeedFullTextRunOutcome<R> | null, error: unknown) {
    this.running.delete(entry.itemId);
    this.busyHosts.delete(entry.host);
    const now = this.deps.clock.now();
    if (outcome?.kind === 'rate-limited') {
      const strikes = (this.hostStrikes.get(entry.host) ?? 0) + 1;
      this.hostStrikes.set(entry.host, strikes);
      const backoff = Math.min(FEED_FULL_TEXT_SITE_GAP_MS * 2 ** strikes, FEED_FULL_TEXT_MAX_RATE_LIMIT_DELAY_MS);
      this.hostReadyAt.set(entry.host, now + Math.max(backoff, outcome.retryAfterMs ?? 0));
      if (entry.attempts < FEED_FULL_TEXT_ATTEMPTS) {
        // Back at the front of the line; the site's wait keeps it from running early.
        this.pending.unshift(entry);
        this.pump();
        return;
      }
      entry.resolve(outcome.result);
    } else {
      this.hostStrikes.delete(entry.host);
      const jitter = Math.floor(this.random() * FEED_FULL_TEXT_SITE_JITTER_MS);
      this.hostReadyAt.set(entry.host, now + FEED_FULL_TEXT_SITE_GAP_MS + jitter);
      if (outcome) entry.resolve(outcome.result);
      else entry.reject(error);
    }
    this.pump();
  }

  private start(entry: Entry<R>) {
    entry.attempts += 1;
    this.running.set(entry.itemId, entry);
    this.busyHosts.add(entry.host);
    this.deps.run({ host: entry.host, itemId: entry.itemId, manual: entry.manual })
      .then(outcome => this.finish(entry, outcome, null), (error: unknown) => this.finish(entry, null, error));
  }

  private pump() {
    if (this.timer !== null) {
      this.deps.clock.clearTimeout(this.timer);
      this.timer = null;
    }
    const now = this.deps.clock.now();
    let wakeAt = Infinity;
    for (let index = 0; index < this.pending.length && this.running.size < FEED_FULL_TEXT_MAX_PARALLEL;) {
      const entry = this.pending[index]!;
      const readyAt = this.hostReadyAt.get(entry.host) ?? 0;
      if (this.busyHosts.has(entry.host)) {
        index += 1;
      } else if (readyAt > now) {
        wakeAt = Math.min(wakeAt, readyAt);
        index += 1;
      } else {
        this.pending.splice(index, 1);
        this.start(entry);
      }
    }
    if (wakeAt !== Infinity && this.running.size < FEED_FULL_TEXT_MAX_PARALLEL) {
      this.timer = this.deps.clock.setTimeout(() => {
        this.timer = null;
        this.pump();
      }, wakeAt - now);
    }
  }

  /** Queues a post; asking again for one already waiting or running joins that request. */
  enqueue(job: FeedFullTextJob): Promise<R> {
    const existing = this.running.get(job.itemId) ?? this.pending.find(entry => entry.itemId === job.itemId);
    if (existing) {
      if (job.manual && !existing.manual && !this.running.has(job.itemId)) {
        this.pending.splice(this.pending.indexOf(existing), 1);
        existing.manual = true;
        this.insert(existing);
        this.pump();
      }
      return existing.promise;
    }
    let resolve!: (result: R) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<R>((ok, fail) => {
      resolve = ok;
      reject = fail;
    });
    this.insert({ ...job, attempts: 0, promise, reject, resolve });
    this.pump();
    return promise;
  }

  pendingCount() {
    return this.pending.length;
  }

  runningCount() {
    return this.running.size;
  }
}

export function createFeedFullTextQueue<R>(deps: FeedFullTextQueueDeps<R>) {
  const queue = new FeedFullTextQueue(deps);
  return {
    enqueue: (job: FeedFullTextJob) => queue.enqueue(job),
    pendingCount: () => queue.pendingCount(),
    runningCount: () => queue.runningCount()
  };
}
