// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { createExternalSearchBackgroundSchedule } from './externalSearchBackgroundSchedule.js';

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup() {
  let active = false;
  const watch = {
    isActive: () => active,
    reconcile: vi.fn(async () => { active = true; }),
    stop: vi.fn(async () => { active = false; }),
    sync: vi.fn(async () => undefined)
  };
  const forgetExpiredFolders = vi.fn(async () => undefined);
  return { forgetExpiredFolders, schedule: createExternalSearchBackgroundSchedule({ forgetExpiredFolders, watch }), watch };
}

it('starts following the folders shortly after launch and keeps retiring departed devices', async () => {
  const { forgetExpiredFolders, schedule, watch } = setup();
  schedule.start();

  await vi.advanceTimersByTimeAsync(19_999);
  expect(watch.reconcile).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(watch.reconcile).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60 * 60_000);

  expect(watch.reconcile).toHaveBeenCalledOnce();
  expect(forgetExpiredFolders).toHaveBeenCalledTimes(5);
  schedule.stop();
  expect(vi.getTimerCount()).toBe(0);
});

it('checks the folders again after sleep', async () => {
  const { schedule, watch } = setup();
  schedule.start();
  await vi.advanceTimersByTimeAsync(20_000);

  schedule.systemResumed();
  await vi.advanceTimersByTimeAsync(0);

  expect(watch.reconcile).toHaveBeenCalledTimes(2);
  schedule.stop();
});

it('releases the folders while the library moves and checks them again afterwards', async () => {
  const { schedule, watch } = setup();
  schedule.start();
  await vi.advanceTimersByTimeAsync(20_000);

  await schedule.pause();
  schedule.systemResumed();
  await vi.advanceTimersByTimeAsync(0);
  expect(watch.reconcile).toHaveBeenCalledOnce();
  schedule.resume();

  expect(watch.reconcile).toHaveBeenCalledTimes(2);
  schedule.stop();
});

it('leaves folder changes before the first check to that check', async () => {
  const { schedule, watch } = setup();
  schedule.start();

  await schedule.foldersChanged();
  expect(watch.sync).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20_000);
  await schedule.foldersChanged();

  expect(watch.sync).toHaveBeenCalledOnce();
  schedule.stop();
});
