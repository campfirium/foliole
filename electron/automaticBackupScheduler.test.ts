// @vitest-environment node

import type { App, PowerMonitor } from 'electron';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { NativeBackupRetentionTier } from '../lib/platform/nativeUtilityContract.js';

const operations = vi.hoisted(() => ({ submit: vi.fn() }));

vi.mock('electron', () => ({ app: {}, powerMonitor: {} }));
vi.mock('./database/backupRestore.js', () => ({ reconcileAutomaticDatabaseBackups: vi.fn() }));
vi.mock('./database/backupSettings.js', () => ({ loadBackupSettings: vi.fn() }));
vi.mock('./database/connection.js', () => ({
  registerDatabaseConnectionReady: vi.fn(), runWithDatabaseConnectionOwner: vi.fn()
}));
vi.mock('./desktopOperations.js', () => ({ submitDesktopOperation: operations.submit }));

import { createAutomaticBackupScheduler } from './automaticBackupScheduler.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 11, 4, 10, 30));
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function createHarness(options: {
  cadence?: NativeBackupRetentionTier | null;
  reconcile?: () => Promise<void>;
  useDefaultSubmit?: boolean;
} = {}) {
  const events = new Map<string, () => void>();
  const settings = { cadence: options.cadence === undefined ? 'hourly' as const : options.cadence };
  const reconcile = vi.fn(options.reconcile ?? (() => Promise.resolve()));
  const on = (event: string, callback: () => void) => {
    events.set(event, callback);
    return {};
  };
  const scheduler = createAutomaticBackupScheduler({
    appRef: { on: on as unknown as App['on'] },
    loadCadence: () => Promise.resolve(settings.cadence),
    powerMonitorRef: { on: on as unknown as PowerMonitor['on'] },
    ...(options.useDefaultSubmit ? {} : { reconcile }),
    registerConnectionReady: (callback) => void events.set('connection-ready', callback)
  });
  return { emit: (event: string) => events.get(event)?.(), reconcile, scheduler, settings };
}

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

it('checks on startup and then once just past each bucket boundary', async () => {
  const harness = createHarness();
  harness.scheduler.start();
  harness.scheduler.start();
  await advance(0);
  expect(harness.reconcile).toHaveBeenCalledTimes(1);

  await advance(30 * MINUTE);
  expect(harness.reconcile).toHaveBeenCalledTimes(1);
  await advance(1_000);
  expect(harness.reconcile).toHaveBeenCalledTimes(2);
  await advance(HOUR);
  expect(harness.reconcile).toHaveBeenCalledTimes(3);

  harness.emit('will-quit');
  expect(vi.getTimerCount()).toBe(0);
  harness.emit('resume');
  await advance(2 * HOUR);
  expect(harness.reconcile).toHaveBeenCalledTimes(3);
});

it.each([
  ['daily', new Date(2026, 11, 5)],
  ['weekly', new Date(2026, 11, 7)],
  ['monthly', new Date(2027, 0, 1)]
] as const)('waits for the next local %s boundary', async (cadence, boundary) => {
  const harness = createHarness({ cadence });
  harness.scheduler.start();
  await advance(boundary.getTime() - Date.now());
  expect(harness.reconcile).toHaveBeenCalledTimes(1);
  await advance(1_000);
  expect(harness.reconcile).toHaveBeenCalledTimes(2);
});

it('splits waits longer than the timer limit', async () => {
  vi.setSystemTime(new Date(2026, 11, 1, 0, 30));
  const timeouts = vi.spyOn(globalThis, 'setTimeout');
  const harness = createHarness({ cadence: 'monthly' });
  harness.scheduler.start();
  await advance(0);
  expect(timeouts.mock.calls.at(-1)?.[1]).toBe(2_147_483_647);
  await advance(2_147_483_647);
  expect(harness.reconcile).toHaveBeenCalledTimes(1);
  await advance(new Date(2027, 0, 1).getTime() + 1_000 - Date.now());
  expect(harness.reconcile).toHaveBeenCalledTimes(2);
});

it('arms nothing without an enabled tier and re-plans after resume, settings and library changes', async () => {
  const harness = createHarness({ cadence: null });
  harness.scheduler.start();
  await advance(0);
  expect(vi.getTimerCount()).toBe(0);

  harness.emit('resume');
  await advance(0);
  harness.settings.cadence = 'hourly';
  harness.scheduler.requestReconcile();
  await advance(0);
  expect(vi.getTimerCount()).toBe(1);
  harness.emit('connection-ready');
  await advance(0);
  expect(harness.reconcile).toHaveBeenCalledTimes(4);
  expect(vi.getTimerCount()).toBe(1);
});

it('merges requests made during a run into one follow-up run', async () => {
  const releases: Array<() => void> = [];
  const harness = createHarness({ reconcile: () => new Promise<void>((resolve) => releases.push(resolve)) });
  harness.scheduler.start();
  await advance(0);
  harness.emit('resume');
  harness.emit('connection-ready');
  harness.scheduler.requestReconcile();
  await advance(2 * HOUR);
  expect(harness.reconcile).toHaveBeenCalledTimes(1);

  releases[0]?.();
  await advance(0);
  expect(harness.reconcile).toHaveBeenCalledTimes(2);
  releases[1]?.();
  await advance(0);
  expect(harness.reconcile).toHaveBeenCalledTimes(2);
});

it('backs off after failures, then waits for the boundary; external events reset the backoff', async () => {
  const harness = createHarness({ cadence: 'daily', reconcile: () => Promise.reject(new Error('disk')) });
  harness.scheduler.start();
  await advance(0);
  let calls = 1;
  for (const minutes of [1, 5, 15, 60]) {
    await advance(minutes * MINUTE - 1);
    expect(harness.reconcile).toHaveBeenCalledTimes(calls);
    await advance(1);
    expect(harness.reconcile).toHaveBeenCalledTimes(++calls);
  }
  await advance(new Date(2026, 11, 5).getTime() - Date.now());
  expect(harness.reconcile).toHaveBeenCalledTimes(5);
  await advance(1_000);
  expect(harness.reconcile).toHaveBeenCalledTimes(6);

  harness.emit('resume');
  await advance(0);
  await advance(MINUTE);
  expect(harness.reconcile).toHaveBeenCalledTimes(8);
});

it('retries a task that library maintenance resolved without running', async () => {
  operations.submit.mockReturnValue({ promise: Promise.resolve(undefined) });
  const harness = createHarness({ useDefaultSubmit: true });
  harness.scheduler.start();
  await advance(0);
  await advance(MINUTE);
  expect(operations.submit).toHaveBeenCalledTimes(2);
});

it('gives the next bucket its own retries after they run out', async () => {
  const harness = createHarness({ cadence: 'daily', reconcile: () => Promise.reject(new Error('unwritable')) });
  harness.scheduler.start();
  await advance(0);
  await advance(81 * MINUTE);
  expect(harness.reconcile).toHaveBeenCalledTimes(5);

  await vi.advanceTimersToNextTimerAsync();
  expect(harness.reconcile).toHaveBeenCalledTimes(6);
  await advance(MINUTE);
  expect(harness.reconcile).toHaveBeenCalledTimes(7);
});
