// @vitest-environment node
// Seeded random sync between two computers and a phone. A failure prints its seed and steps; replay it with
// FOLIOLE_SYNC_SIM_SEED. See electron/sync/README-sync-tests.md.
import path from 'node:path';

import { it, vi } from 'vitest';

const ids = vi.hoisted(() => ({ next: null as (() => string) | null }));
vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();
  const randomUUID = () => ids.next?.() ?? actual.randomUUID();
  return { ...actual, default: { ...actual, randomUUID }, randomUUID };
});
vi.mock('../ipc/paths.js', async () => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { resolveAppPaths: () => ({
    app_cache_dir: path.join(desktopRuntime.appRoot, 'cache'), app_config_dir: path.join(desktopRuntime.appRoot, 'config'),
    app_data_dir: path.join(desktopRuntime.appRoot, 'app-data'), app_log_dir: path.join(desktopRuntime.appRoot, 'logs'),
    documents_dir: path.join(desktopRuntime.appRoot, 'Documents')
  }) };
});
vi.mock('./companionLanPayloads.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('./companionLanPayloads.js')>()),
    resolveDesktopHostName: () => desktopRuntime.hostName };
});
vi.mock('../../src/shared/platform/companion/runtime/iosCompanionDatabaseBootstrap.js', async () => {
  const { phoneRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  const run = (task: (db: unknown) => unknown) => task(phoneRuntime.db);
  return { getIosCompanionDatabaseOwner: () => ({ databasePath: phoneRuntime.databasePath, read: run, runWriter: run }) };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));

import { runSeed, selectedSeeds } from './syncSimulatorRun.testSupport.js';

const range = (count: number) => Array.from({ length: count }, (_, index) => index + 1);
/** A few seeds on a developer's Mac; remote quality runs them all. */
const SEEDS = selectedSeeds(process.env, range(process.env.CI ? 30 : 2));
const STEPS = Number(process.env.FOLIOLE_SYNC_SIM_STEPS ?? 40);

it.each(SEEDS)('keeps computers and phone whole through random sync, seed %i',
  { meta: { calibratedMs: 5_000 }, timeout: 300_000 },
  async seed => { await runSeed(seed, STEPS, next => { ids.next = next; }); });
