// @vitest-environment node
// A device joins with the group's data and the group changes before it has received everything. Fixed sequences of
// the simulator; see electron/sync/README-sync-tests.md.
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
    resolveDesktopHostName: () => desktopRuntime.hostName, resolveDesktopPlatformLabel: () => 'desktop' };
});
vi.mock('../../src/shared/platform/companion/runtime/iosCompanionDatabaseBootstrap.js', async () => {
  const { phoneRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  const { createCompanionEditHistorySession } = await import(
    '../../src/shared/platform/companion/editing/companionEditHistorySession.js');
  // One owner per phone library, as one app has: writes check it did not change under them.
  const owners = new Map<string, object>();
  return { getIosCompanionDatabaseOwner: () => {
    const { db, databasePath } = phoneRuntime;
    if (!owners.has(databasePath)) {
      const session = createCompanionEditHistorySession(db as never);
      const run = (task: (db: unknown) => unknown) => task(session);
      // Reads stay outside the writer session, so they cannot join a transaction another task opened.
      const read = (task: (db: unknown) => unknown) => task(db);
      owners.set(databasePath, { databasePath, read, runWriter: run });
    }
    return owners.get(databasePath);
  } };
});
vi.mock('../deviceAnchorStore.js', async (importOriginal) => {
  const { desktopRuntime } = await import('./syncDesktopRuntime.testSupport.js');
  return { ...(await importOriginal<typeof import('../deviceAnchorStore.js')>()),
    loadDesktopDeviceIdentity: () => Promise.resolve({ anchor_file: '', identity: desktopRuntime.identity }) };
});
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android', isNativePlatform: () => true }, registerPlugin: vi.fn(() => ({})) }));

import { onlyAPhoneIsLeftMidway, providerGoesMidway, providerRestoresABackupMidway, restoreTheProviderHasNotHeardOf }
  from './syncSimulatorAdoptionScenarios.testSupport.js';
import { withWorld } from './syncSimulatorRun.testSupport.js';
import type { SimWorld } from './syncSimulatorWorld.testSupport.js';

const SCENARIO = { meta: { calibratedMs: 3_000 }, timeout: 120_000 };
const scenario = async (body: (world: SimWorld) => Promise<void>) => {
  await withWorld(0, next => { ids.next = next; }, body);
};

it.each(['computer', 'phone'] as const)('starts over when the provider restores a backup while a %s receives', SCENARIO,
  joining => scenario(world => providerRestoresABackupMidway(world, joining)));
it.each(['leaves', 'is removed'] as const)('goes on from another computer when the provider %s midway', SCENARIO,
  how => scenario(world => providerGoesMidway(world, how)));
it('goes on from a phone when the only other computer leaves midway', SCENARIO, () => scenario(onlyAPhoneIsLeftMidway));
it('still receives a restore its provider had not heard of', SCENARIO, () => scenario(restoreTheProviderHasNotHeardOf));
