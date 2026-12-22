// @vitest-environment node
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appData = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_cache_dir: path.join(appData, 'cache'), app_config_dir: path.join(appData, 'config'),
  app_data_dir: appData, app_log_dir: path.join(appData, 'logs')
}) }));
// A migration in progress is immediately eligible; the settings and source reads stay real.
vi.mock('../database/readwiseSourceCutover.js', async (importOriginal) => ({
  ...await importOriginal<typeof import('../database/readwiseSourceCutover.js')>(),
  loadReadwiseSourceCutover: () => ({ status: 'migration-in-progress', version: 1 })
}));
vi.mock('../database/readwiseHostAssignment.js', () => ({
  loadReadwiseHostAssignment: () => ({ current_host_name: 'Timer test', is_active: true })
}));
vi.mock('./readwiseApiConnectionState.js', () => ({ isStoredReadwiseApiConnectionReady: () => true }));
const runImport = vi.hoisted(() => vi.fn());
vi.mock('./readwiseApiImportRun.js', () => ({
  cancelReadwiseApiImport: vi.fn(), runReadwiseApiImport: runImport
}));

import { initializeDatabaseConnection } from '../../lib/core/database/index.js';
import { closeDatabaseConnection, openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDesktopDeviceProfileFixture } from '../database/deviceIdentityTestSupport.js';
import { ensureReadwiseRemoteSource } from '../database/readwiseRemoteIdentity.js';
import { saveJsonSetting } from '../database/settingsStore.js';

import { startReadwiseApiScheduler, stopReadwiseApiScheduler } from './readwiseApiScheduler.js';

const DONE = { completed_at: '2026-10-01T00:00:00.000Z', failed_count: 0, imported_count: 0,
  source_count: 0, status: 'completed' };
let uncaught: unknown[] = [];
const record = (error: unknown) => { uncaught.push(error); };
let previousUncaught: NodeJS.UncaughtExceptionListener[] = [];
let previousUnhandled: NodeJS.UnhandledRejectionListener[] = [];

beforeEach(async () => {
  appData = await mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-timer-owner-'));
  initializeDatabaseConnection(openDatabaseConnection());
  initializeDesktopDeviceProfileFixture('Timer test');
  saveJsonSetting('readwise_source_mode', { mode: 'off', version: 1 });
  ensureReadwiseRemoteSource();
  runImport.mockReset();
  uncaught = [];
  previousUncaught = process.listeners('uncaughtException');
  previousUnhandled = process.listeners('unhandledRejection');
  process.removeAllListeners('uncaughtException').on('uncaughtException', record);
  process.removeAllListeners('unhandledRejection').on('unhandledRejection', record);
});
afterEach(async () => {
  stopReadwiseApiScheduler();
  process.removeAllListeners('uncaughtException');
  process.removeAllListeners('unhandledRejection');
  previousUncaught.forEach((listener) => process.on('uncaughtException', listener));
  previousUnhandled.forEach((listener) => process.on('unhandledRejection', listener));
  closeDatabaseConnection();
  await rm(appData, { force: true, recursive: true });
});

const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 50));

function holdDatabase() {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const owner = runWithDatabaseConnectionOwner(() => gate);
  return async () => { release(); await owner; };
}

it('waits for the database when the timer fires during other work', async () => {
  let finish = () => {};
  runImport.mockReturnValue(new Promise((resolve) => { finish = () => resolve(DONE); }));
  await startReadwiseApiScheduler();
  const release = holdDatabase();
  try {
    await pause();
    expect(uncaught).toEqual([]);
    expect(runImport).not.toHaveBeenCalled();
  } finally { await release(); }
  await vi.waitFor(() => expect(runImport).toHaveBeenCalledTimes(1));
  // The desktop task queue is shared, so leave no import running behind.
  stopReadwiseApiScheduler();
  finish();
});

it('does not start the import when stopped while waiting for the database', async () => {
  await startReadwiseApiScheduler();
  const release = holdDatabase();
  try {
    await pause();
    stopReadwiseApiScheduler();
  } finally { await release(); }
  await pause();
  expect(uncaught).toEqual([]);
  expect(runImport).not.toHaveBeenCalled();
});

it('schedules the next run after an import that finishes while the database is busy', async () => {
  let finish = () => {};
  runImport.mockReturnValueOnce(new Promise((resolve) => { finish = () => resolve(DONE); }))
    .mockReturnValue(new Promise(() => {}));
  await startReadwiseApiScheduler();
  await vi.waitFor(() => expect(runImport).toHaveBeenCalledTimes(1));
  const release = holdDatabase();
  try {
    finish();
    await pause();
    expect(uncaught).toEqual([]);
  } finally { await release(); }
  await vi.waitFor(() => expect(runImport).toHaveBeenCalledTimes(2));
});
