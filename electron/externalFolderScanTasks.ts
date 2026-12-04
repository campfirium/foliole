import type { NativeExternalFolderScan, NativeExternalFolderScansChange } from '../lib/platform/nativeExternalFolderScanContract.js';

import type {
  ExternalFolderChange,
  ExternalFolderScanObserver,
  ExternalSearchWorkContext
} from './database/externalFolderScan.js';
import type { DesktopTaskHandle, DesktopTaskPriority, DesktopTaskContext } from './desktopTaskTypes.js';
import { mergeExternalFolderChanges } from './externalFolderChangeSet.js';

export interface ExternalFolderScanTarget {
  /** Changes whenever the folder has to be scanned differently, such as after a new path. */
  configKey: string;
  folderId: string;
  neverIndexed: boolean;
}

export interface ExternalFolderScanTasksArgs {
  loadTargets: () => Promise<ExternalFolderScanTarget[]>;
  publish: (change: NativeExternalFolderScansChange) => void;
  publishIntervalMs?: number;
  scan: (folderId: string, options: {
    changes?: ExternalFolderChange[];
    forceRead: boolean;
    observer: ExternalFolderScanObserver;
    taskContext: ExternalSearchWorkContext;
  }) => Promise<unknown>;
  submit: (args: { priority: DesktopTaskPriority; run: (context: DesktopTaskContext) => Promise<unknown> }) => DesktopTaskHandle;
}

interface ScanJob {
  cancelled: boolean;
  changed: boolean;
  /** Reported paths still to look at; null when the whole folder is to be scanned. */
  changes: ExternalFolderChange[] | null;
  completed: number;
  configKey: string;
  done: Promise<void>;
  folderId: string;
  forceRead: boolean;
  handle: DesktopTaskHandle | null;
  manual: boolean;
  reject: (error: unknown) => void;
  resolve: () => void;
  stage: NativeExternalFolderScan['stage'];
  started: boolean;
  total: number | null;
  visible: boolean;
}

type ScanRequest = { changes?: ExternalFolderChange[] | undefined; forceRead: boolean; manual: boolean };
type ScanPublisher = ReturnType<typeof createScanPublisher>;

const PUBLISH_INTERVAL_MS = 400;
/** A few saved files are stored at once; showing them would only flash the folder row. */
const QUIET_CHANGE_LIMIT = 50;

function createJob(target: ExternalFolderScanTarget, request: ScanRequest): ScanJob {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const done = new Promise<void>((onResolve, onReject) => {
    resolve = onResolve;
    reject = onReject;
  });
  void done.catch(() => undefined);
  return {
    cancelled: false, changed: false, changes: mergeExternalFolderChanges([], request.changes), completed: 0, configKey: target.configKey, done, folderId: target.folderId,
    forceRead: request.forceRead, handle: null, manual: request.manual, reject, resolve, stage: 'queued',
    started: false, total: null, visible: request.manual || target.neverIndexed
  };
}

function createScanPublisher(read: () => NativeExternalFolderScan[], args: ExternalFolderScanTasksArgs) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let foldersChanged = false;
  let shown = 0;
  const flush = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    const scans = read();
    // A routine check that found nothing never reaches the interface.
    if (!foldersChanged && shown === 0 && scans.length === 0) return;
    const change = { folders_changed: foldersChanged, scans };
    foldersChanged = false;
    shown = scans.length;
    args.publish(change);
  };
  return {
    now(changedFolders = false) {
      foldersChanged ||= changedFolders;
      flush();
    },
    soon() {
      timer ??= setTimeout(flush, args.publishIntervalMs ?? PUBLISH_INTERVAL_MS);
    }
  };
}

function createJobObserver(job: ScanJob, publisher: ScanPublisher): ExternalFolderScanObserver {
  return {
    changed: () => { job.changed = true; },
    progress: (progress) => {
      const stageChanged = job.stage !== progress.stage;
      job.stage = progress.stage;
      job.completed = progress.completed;
      job.total = progress.total ?? null;
      const appeared = !job.visible && progress.stage === 'read'
        && (progress.total ?? 0) > (job.changes ? QUIET_CHANGE_LIMIT : 0);
      job.visible ||= appeared;
      if (!job.visible) return;
      if (appeared || stageChanged) publisher.now();
      else publisher.soon();
    }
  };
}

function createScanQueue() {
  return {
    queue: [] as ScanJob[],
    running: null as ScanJob | null,
    enqueue(target: ExternalFolderScanTarget, request: ScanRequest) {
      if (request.manual && this.running?.folderId === target.folderId) this.running.visible = true;
      const waiting = this.queue.find((job) => job.folderId === target.folderId);
      if (!waiting) {
        const job = createJob(target, request);
        this.queue.push(job);
        return job;
      }
      waiting.changes = waiting.changes && mergeExternalFolderChanges(waiting.changes, request.changes);
      waiting.forceRead ||= request.forceRead;
      waiting.manual ||= request.manual;
      waiting.visible ||= request.manual || target.neverIndexed;
      return waiting;
    },
    isEmpty() {
      return !this.running && this.queue.length === 0;
    },
    snapshot(): NativeExternalFolderScan[] {
      const shown = new Map<string, ScanJob>();
      for (const job of [...(this.running ? [this.running] : []), ...this.queue]) {
        if (job.visible && !job.cancelled && !shown.has(job.folderId)) shown.set(job.folderId, job);
      }
      return [...shown.values()].map((job) => ({
        completed: job.completed, folder_id: job.folderId, stage: job.stage, total: job.total
      }));
    },
    /** Manual scans go first. */
    takeNext() {
      const next = this.queue.find((job) => job.manual) ?? this.queue[0];
      if (next) this.queue = this.queue.filter((job) => job !== next);
      this.running = next ?? null;
      return next;
    },
    cancel(matches: (job: ScanJob) => boolean) {
      const dropped = this.queue.filter(matches);
      this.queue = this.queue.filter((job) => !matches(job));
      dropped.forEach((job) => job.resolve());
      const running = this.running;
      if (!running || !matches(running)) return;
      running.cancelled = true;
      running.handle?.cancel();
      // Nothing is in hand yet, so whoever asked does not have to wait for the scheduler.
      if (!running.started) running.resolve();
    }
  };
}

function createScanRunner(
  jobs: ReturnType<typeof createScanQueue>,
  publisher: ScanPublisher,
  args: ExternalFolderScanTasksArgs
) {
  let idleWaiters: (() => void)[] = [];

  async function runJob(job: ScanJob, context: DesktopTaskContext) {
    if (job.cancelled) return;
    job.started = true;
    job.stage = 'traverse';
    if (job.visible) publisher.now();
    await args.scan(job.folderId, {
      ...(job.changes ? { changes: job.changes } : {}),
      forceRead: job.forceRead,
      observer: createJobObserver(job, publisher),
      taskContext: { progress: context.progress, signal: context.signal, yieldIfNeeded: context.yieldIfNeeded }
    });
  }

  async function execute(job: ScanJob) {
    try {
      job.handle = args.submit({
        priority: job.manual ? 'foreground' : 'background',
        run: (context) => runJob(job, context)
      });
      await job.handle.promise;
      job.resolve();
    } catch (error) {
      job.reject(error);
    } finally {
      jobs.running = null;
      // A scan that started may have stored folder state, even when it was cancelled or failed.
      publisher.now(job.started && (job.visible || job.changed));
      pump();
    }
  }

  function pump() {
    if (jobs.running) return;
    const next = jobs.takeNext();
    if (next) void execute(next);
    else idleWaiters.splice(0).forEach((resolve) => resolve());
  }

  return {
    pump,
    whenIdle() {
      if (jobs.isEmpty()) return Promise.resolve();
      return new Promise<void>((resolve) => { idleWaiters.push(resolve); });
    }
  };
}

/**
 * One scan runs at a time. A folder holds at most one running and one waiting scan, and repeated
 * requests merge into the waiting one.
 */
export function createExternalFolderScanTasks(args: ExternalFolderScanTasksArgs) {
  const jobs = createScanQueue();
  const publisher = createScanPublisher(() => jobs.snapshot(), args);
  const runner = createScanRunner(jobs, publisher, args);

  function cancelWhere(matches: (job: ScanJob) => boolean) {
    jobs.cancel(matches);
    publisher.now();
  }

  /** Cancels scans of folders that were removed, disconnected or reconfigured. */
  function cancelOutdated(targets: ExternalFolderScanTarget[]) {
    const current = new Map(targets.map((target) => [target.folderId, target.configKey]));
    cancelWhere((job) => current.get(job.folderId) !== job.configKey);
  }

  function schedule(targets: ExternalFolderScanTarget[], request: ScanRequest) {
    const requested = targets.map((target) => jobs.enqueue(target, request));
    publisher.now();
    runner.pump();
    return Promise.all(requested.map((job) => job.done)).then(() => undefined);
  }

  return {
    cancel: (folderId: string) => cancelWhere((job) => job.folderId === folderId),
    /** Drops scans of folders that were removed or reconfigured, then checks every folder again. */
    async configurationChanged() {
      const targets = await args.loadTargets();
      cancelOutdated(targets);
      await schedule(targets, { forceRead: false, manual: false });
    },
    /** Resolves when the requested scans have finished or been cancelled. Reported paths need their folder. */
    async request(request: ScanRequest & { folderId?: string | undefined }) {
      const targets = (await args.loadTargets())
        .filter((target) => !request.folderId || target.folderId === request.folderId);
      await schedule(targets, request);
    },
    whenIdle: () => runner.whenIdle()
  };
}
