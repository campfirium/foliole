import { afterEach, expect, it, vi } from 'vitest';

import type { NativeExternalFolderScansChange } from '../lib/platform/nativeExternalFolderScanContract.js';

import type { ExternalFolderChange, ExternalFolderScanObserver } from './database/externalFolderScan.js';
import {
  createExternalFolderScanTasks,
  type ExternalFolderScanTarget,
  type ExternalFolderScanTasksArgs
} from './externalFolderScanTasks.js';

afterEach(() => {
  vi.useRealTimers();
});

interface StartedScan {
  changes: ExternalFolderChange[] | undefined;
  finish: () => void;
  folderId: string;
  forceRead: boolean;
  observer: ExternalFolderScanObserver;
  signal: AbortSignal;
}

function setup(initial: ExternalFolderScanTarget[] = [target('a'), target('b')]) {
  let targets = initial;
  const started: StartedScan[] = [];
  const published: NativeExternalFolderScansChange[] = [];
  const tasks = createExternalFolderScanTasks({
    loadTargets: async () => targets,
    publish: (change) => published.push(change),
    publishIntervalMs: 400,
    scan: (folderId, options) => new Promise<void>((resolve, reject) => {
      const signal = options.taskContext.signal!;
      signal.addEventListener('abort', () => reject(new DOMException('AbortError', 'AbortError')));
      started.push({ changes: options.changes, finish: resolve, folderId, forceRead: options.forceRead,
        observer: options.observer, signal });
    }),
    submit: submitImmediately
  });
  return { published, setTargets: (next: ExternalFolderScanTarget[]) => { targets = next; }, started, tasks };
}

// Stands in for the desktop scheduler: it runs at once and swallows aborts.
const submitImmediately: ExternalFolderScanTasksArgs['submit'] = ({ run }) => {
  const controller = new AbortController();
  const promise = Promise.resolve().then(() => run({
    hasHigherPriorityPending: () => false,
    logger: { error: () => undefined, info: () => undefined },
    progress: () => undefined,
    signal: controller.signal,
    yieldIfNeeded: async () => undefined
  })).catch((error) => {
    if (!controller.signal.aborted) throw error;
    return undefined;
  });
  return { cancel: () => controller.abort(), id: 'scan', promise };
};

function target(folderId: string, overrides: Partial<ExternalFolderScanTarget> = {}): ExternalFolderScanTarget {
  return { configKey: `/${folderId}`, folderId, neverIndexed: false, ...overrides };
}

const settle = () => new Promise<void>((resolve) => { setTimeout(resolve, 0); });
const routine = { forceRead: false, manual: false };
const manual = { forceRead: true, manual: true };

it('publishes nothing for a routine check that finds no change', async () => {
  const { published, started, tasks } = setup([target('a')]);
  const done = tasks.request(routine);
  await settle();
  started[0]!.observer.progress({ completed: 200, stage: 'traverse' });
  started[0]!.finish();
  await done;

  expect(published).toEqual([]);
});

it('shows a routine check once it reads changed files, and reports the folders as changed', async () => {
  const { published, started, tasks } = setup([target('a')]);
  const done = tasks.request(routine);
  await settle();
  started[0]!.observer.progress({ completed: 0, stage: 'read', total: 3 });
  started[0]!.observer.changed();

  expect(published.at(-1)).toEqual({
    folders_changed: false, scans: [{ completed: 0, folder_id: 'a', stage: 'read', total: 3 }]
  });
  started[0]!.finish();
  await done;
  expect(published.at(-1)).toEqual({ folders_changed: true, scans: [] });
});

it('throttles progress to the latest count', async () => {
  const { published, started, tasks } = setup([target('a')]);
  void tasks.request(manual);
  await settle();
  vi.useFakeTimers();
  const before = published.length;
  for (let completed = 1; completed <= 50; completed += 1) {
    started[0]!.observer.progress({ completed, stage: 'traverse' });
  }
  expect(published).toHaveLength(before);
  vi.advanceTimersByTime(400);

  expect(published).toHaveLength(before + 1);
  expect(published.at(-1)?.scans).toMatchObject([{ completed: 50 }]);
});

it('merges repeated requests for a folder into one follow-up that keeps the forced read', async () => {
  const { started, tasks } = setup([target('a')]);
  const first = tasks.request(routine);
  await settle();
  const second = tasks.request(routine);
  const third = tasks.request(manual);
  await settle();
  started[0]!.finish();
  await settle();
  started[1]!.finish();
  await Promise.all([first, second, third]);

  expect(started.map((scan) => scan.forceRead)).toEqual([false, true]);
});

it('resolves a cancelled manual scan and moves on to the next folder', async () => {
  const { published, started, tasks } = setup();
  const done = tasks.request(manual);
  await settle();
  tasks.cancel('a');
  await settle();

  expect(started[0]!.signal.aborted).toBe(true);
  expect(started.map((scan) => scan.folderId)).toEqual(['a', 'b']);
  expect(published.at(-1)?.scans.map((scan) => scan.folder_id)).toEqual(['b']);
  started[1]!.finish();
  await done;
  await tasks.whenIdle();
});

it('drops a waiting scan when it is cancelled', async () => {
  const { started, tasks } = setup();
  const done = tasks.request(manual);
  await settle();
  tasks.cancel('b');
  started[0]!.finish();
  await done;

  expect(started.map((scan) => scan.folderId)).toEqual(['a']);
});

it('restarts the scan of a reconfigured folder and stops the scan of a removed one', async () => {
  const { setTargets, started, tasks } = setup();
  void tasks.request(routine);
  await settle();
  setTargets([target('a', { configKey: '/moved' })]);
  void tasks.configurationChanged();
  await settle();

  expect(started[0]!.signal.aborted).toBe(true);
  expect(started.map((scan) => scan.folderId)).toEqual(['a', 'a']);
  started[1]!.finish();
  await tasks.whenIdle();
  expect(started).toHaveLength(2);
});

it('rejects a manual request when the scan fails', async () => {
  const tasks = createExternalFolderScanTasks({
    loadTargets: async () => [target('a')],
    publish: () => undefined,
    scan: async () => { throw new Error('disk gone'); },
    submit: submitImmediately
  });

  await expect(tasks.request(manual)).rejects.toThrow('disk gone');
});

it('merges reported paths into the waiting scan and lets a whole scan absorb them', async () => {
  const { published, started, tasks } = setup();
  const change = (relativePath: string) => ({ changes: [{ relativePath, renamed: false }], folderId: 'a', forceRead: false, manual: false });
  void tasks.request(change('first.md'));
  await vi.waitFor(() => expect(started).toHaveLength(1));

  void tasks.request(change('second.md'));
  void tasks.request(change('third.md'));
  await Promise.resolve();
  started[0]!.finish();
  await vi.waitFor(() => expect(started).toHaveLength(2));
  expect(started[1]!.changes?.map((item) => item.relativePath)).toEqual(['second.md', 'third.md']);
  // Reading a handful of saved files stays out of sight.
  started[1]!.observer.progress({ completed: 1, stage: 'read', total: 2 });
  expect(published).toEqual([]);

  void tasks.request(change('fourth.md'));
  void tasks.request({ folderId: 'a', forceRead: false, manual: false });
  void tasks.request(change('fifth.md'));
  await Promise.resolve();
  started[1]!.finish();
  await vi.waitFor(() => expect(started).toHaveLength(3));
  expect(started[2]!.changes).toBeUndefined();
  started[2]!.finish();
});
