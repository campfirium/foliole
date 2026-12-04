// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  isDesktopTaskUnderPressure,
  recordDesktopTaskDelay,
  reportDesktopTaskResponsiveness,
  resetDesktopTaskPressureForTests,
  sampleDesktopStartupResponsiveness,
  waitForDesktopTaskPressureRelief
} from './desktopTaskPressure.js';
import { DesktopTaskScheduler } from './desktopTaskScheduler.js';

const appendBootEvent = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock('./ipc/boot.js', () => ({ appendBootEvent }));

beforeEach(() => {
  vi.useFakeTimers();
  resetDesktopTaskPressureForTests();
  appendBootEvent.mockClear();
});
afterEach(() => {
  resetDesktopTaskPressureForTests();
  vi.useRealTimers();
});

const heavy = [{ resource: 'cpu-heavy' as const }];
const createScheduler = (now?: () => number) => new DesktopTaskScheduler({ appendEvent: async () => undefined, ...(now ? { now } : {}) });
const task = (run: Parameters<DesktopTaskScheduler['submit']>[0]['run']) =>
  ({ concurrencyKey: 'heavy', id: 'heavy', label: 'heavy', priority: 'background' as const, resources: heavy, run, source: 'test' });

it('keeps no timer while nothing is under pressure', () => {
  recordDesktopTaskDelay(50, 0);

  expect(isDesktopTaskUnderPressure()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

it('samples recovery only until three calm samples clear the pressure', async () => {
  reportDesktopTaskResponsiveness(51);
  const relieved = vi.fn();
  void waitForDesktopTaskPressureRelief(new AbortController().signal).then(relieved);

  await vi.advanceTimersByTimeAsync(500);
  expect(relieved).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(250);

  expect(relieved).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(0);
});

it('starts queued heavy work after recovery without any outside kick', async () => {
  const run = vi.fn();
  reportDesktopTaskResponsiveness(75);
  createScheduler().submit(task(run));

  await vi.advanceTimersByTimeAsync(500);
  expect(run).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(260);

  expect(run).toHaveBeenCalledTimes(1);
});

it('holds running heavy work that resumes late, and logs only stalls of a second or more', async () => {
  let drift = 0;
  const done = vi.fn();
  const handle = createScheduler(() => { drift += 60; return drift; }).submit(task(async (context) => {
    await context.yieldIfNeeded();
    done();
  }));

  await vi.advanceTimersByTimeAsync(10);
  expect(isDesktopTaskUnderPressure()).toBe(true);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(800);
  await handle.promise;

  expect(done).toHaveBeenCalledTimes(1);
  expect(appendBootEvent).not.toHaveBeenCalled();
  recordDesktopTaskDelay(1000, 0);
  expect(appendBootEvent).toHaveBeenCalledWith('app_responsive', { driftMs: 1000, intervalMs: 0 });
});

it('counts a chunk that holds the thread as pressure, but not one waiting on something else', async () => {
  const chunks: boolean[] = [];
  const handle = createScheduler().submit(task(async (context) => {
    await context.yieldIfNeeded();
    await new Promise((resolve) => setTimeout(resolve, 300));
    chunks.push(isDesktopTaskUnderPressure());
    await context.yieldIfNeeded();
    vi.setSystemTime(Date.now() + 300);
    await context.yieldIfNeeded();
    chunks.push(true);
  }));

  await vi.advanceTimersByTimeAsync(320);
  expect(chunks).toEqual([false]);
  expect(isDesktopTaskUnderPressure()).toBe(true);
  await vi.advanceTimersByTimeAsync(800);
  await handle.promise;

  expect(chunks).toEqual([false, true]);
  expect(vi.getTimerCount()).toBe(0);
});

it('ends a task cancelled between its yield and the pressure wait', async () => {
  const scheduler = createScheduler();
  const handle = scheduler.submit({ ...task(async (context) => {
    const yielded = context.yieldIfNeeded();
    reportDesktopTaskResponsiveness(75);
    handle.cancel();
    await yielded;
  }), cancellable: true });
  const settled = vi.fn();
  void handle.promise.then(settled);

  await vi.advanceTimersByTimeAsync(10);

  expect(settled).toHaveBeenCalledTimes(1);
});

it('resumes both the held task and the queued one, after repeated pressure too', async () => {
  const scheduler = createScheduler();
  const finished: string[] = [];
  const submit = (id: string) => scheduler.submit({ ...task(async (context) => {
    reportDesktopTaskResponsiveness(75);
    await context.yieldIfNeeded();
    finished.push(id);
  }), concurrencyKey: id, id });
  submit('first');
  submit('second');

  await vi.advanceTimersByTimeAsync(3000);

  expect(finished).toEqual(['first', 'second']);
  expect(vi.getTimerCount()).toBe(0);
});

it('writes exactly one startup responsiveness sample', async () => {
  sampleDesktopStartupResponsiveness();
  await vi.advanceTimersByTimeAsync(10_000);

  expect(appendBootEvent).toHaveBeenCalledTimes(1);
  expect(appendBootEvent).toHaveBeenCalledWith('app_responsive', { driftMs: 0, intervalMs: 250 });
  expect(vi.getTimerCount()).toBe(0);
});
