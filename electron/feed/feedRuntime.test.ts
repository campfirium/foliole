// @vitest-environment node

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => ({ coordinator: null as null | { assertAccess: () => void } }));
const diagnostics = vi.hoisted(() => ({ append: vi.fn() }));
const settings = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
const subscriptions = vi.hoisted(() => ({ list: vi.fn(() => [] as unknown[]), get: vi.fn(() => null) }));

vi.mock('electron', () => ({ net: {}, session: { fromPartition: vi.fn() } }));
vi.mock('../database/connection.js', async () => {
  const { SqliteConnectionCoordinator } = await import('../database/sqliteConnectionCoordinator.js');
  const coordinator = new SqliteConnectionCoordinator();
  database.coordinator = coordinator;
  return {
    openDatabaseConnection: () => { coordinator.assertAccess(); return { sqlite: {} }; },
    resolveDatabasePath: () => '/library/foliole.db',
    runWithDatabaseConnectionOwner: (execute: () => unknown) => coordinator.runExclusive(execute)
  };
});
vi.mock('../database/settingsStore.js', () => ({
  loadJsonSetting: () => {
    database.coordinator?.assertAccess();
    return settings.value;
  },
  saveJsonSetting: vi.fn()
}));
vi.mock('../../lib/core/feed/feedSidecarSchema.js', () => ({ ensureFeedSidecar: vi.fn(), FEED_SIDECAR_FILE_NAME: 'foliole-feed.db' }));
vi.mock('../../lib/core/feed/feedSubscriptions.js', () => ({ getFeedSubscription: subscriptions.get, listFeedSubscriptions: subscriptions.list }));
vi.mock('../diagnostics/mainProcessDiagnostics.js', () => ({ appendMainProcessDiagnosticLog: diagnostics.append }));
vi.mock('../ipc/runtimeStateChangedEvents.js', () => ({ notifyRuntimeStateChanged: vi.fn() }));
vi.mock('../import/webPageRead.js', () => ({ readSavedWebPageRules: vi.fn() }));

import { runWithDatabaseConnectionOwner } from '../database/connection.js';

import { queueAutoFullText, startFeedScheduler, stopFeedScheduler } from './feedRuntime.js';

/** Another startup task already waiting for the database: it takes over as soon as the current owner releases. */
function holdDatabaseNext() {
  let release = () => {};
  const done = runWithDatabaseConnectionOwner(() => new Promise<void>((resolve) => { release = resolve; }));
  return { done, release: () => release() };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  stopFeedScheduler();
  vi.useRealTimers();
  vi.clearAllMocks();
});

it('arms automatic fetching when another task takes the database right after the subscriptions are read', async () => {
  settings.value = { enabled: true, intervalMinutes: 30, refreshOnLaunch: false };

  startFeedScheduler();
  // The first owner makes the subscription read queue; the second takes over as soon as that read releases.
  const first = holdDatabaseNext();
  await settle();
  const second = holdDatabaseNext();
  first.release();
  await first.done;
  await settle();
  second.release();
  await second.done;
  await settle();

  expect(diagnostics.append).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(1);
});

it('waits for the database before reading the switch for automatic full text', async () => {
  settings.value = { enabled: true };
  const other = holdDatabaseNext();

  const queued = queueAutoFullText('source');
  await settle();
  other.release();
  await queued;

  expect(subscriptions.get).toHaveBeenCalled();
  expect(diagnostics.append).not.toHaveBeenCalled();
});
