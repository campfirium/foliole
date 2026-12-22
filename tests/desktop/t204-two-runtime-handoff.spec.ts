import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

import type { ElectronApplication } from '@playwright/test';

import { createSyncGroupDeviceIdentity } from '../../lib/platform/syncGroupUnifiedContract';
import { launchDesktopSession } from '../../scripts/desktop/playwright-desktop-harness.mjs';

import { expect, test, type DesktopSession } from './harness/fixtures';
import { freePort } from './harness/freePort';
import { expectWorkspaceShell } from './harness/settings';
import { createT178ApiAcceptanceSession, type T178AcceptanceSession as RuntimeSession } from './harness/t178ApiAcceptanceSession';

const GROUP_ID = 't204-two-runtime-group';
const OLD_ANCHOR = '11111111-1111-4111-8111-111111111111';
const NEW_ANCHOR = '22222222-2222-4222-8222-222222222222';
const OLD_ID = createSyncGroupDeviceIdentity({ device_anchor: OLD_ANCHOR,
  group_id: GROUP_ID, library_path: '/library/old', path_flavor: 'posix' }).identity_key;
const NEW_ID = createSyncGroupDeviceIdentity({ device_anchor: NEW_ANCHOR,
  group_id: GROUP_ID, library_path: '/library/new', path_flavor: 'posix' }).identity_key;
const RECEIPT_PATH = path.resolve('.tmp/artifacts/desktop-acceptance/t204/two-runtime-handoff.json');

async function seed(app: ElectronApplication, input: {
  groupKey: string; isOld: boolean; unassigned?: boolean;
}) {
  await app.evaluate(async (_electron, fixture) => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const settings = require(pathApi.join(process.cwd(), 'dist/electron/database/settingsStore.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      const driver = connection.openDatabaseConnection().driver;
      driver.execute(`INSERT INTO sync_groups
        (group_id,display_name,workgroup_key,created_at,updated_at)
        VALUES (?,?,?,?,?)`, [fixture.groupId, 'T204 Group', fixture.groupKey, 'now', 'now']);
      driver.execute(`INSERT INTO sync_group_local_state
        (singleton_id,group_id,local_device_identity_key,state,updated_at)
        VALUES (1,?,?,?,?)`, [fixture.groupId, fixture.isOld ? fixture.oldId : fixture.newId, 'active', 'now']);
      for (const [id, name, anchor, libraryPath] of [
        [fixture.oldId, 'Old Desktop', fixture.oldAnchor, '/library/old'],
        [fixture.newId, 'New Desktop', fixture.newAnchor, '/library/new']
      ]) {
        driver.execute(`INSERT INTO sync_group_devices
          (group_id,device_identity_key,device_anchor,canonical_library_path,device_name,
           platform,state,joined_at,left_at,last_seen_at,updated_at)
          VALUES (?,?,?,?,?,'macOS','active','now',NULL,'now','now')`,
        [fixture.groupId, id, anchor, libraryPath, name]);
      }
      if (!fixture.unassigned) settings.saveJsonSetting('readwise_active_host', {
        device_identity_key: fixture.oldId, epoch: 0, host_name: 'Old Desktop'
      });
    });
  }, { ...input, groupId: GROUP_ID, oldId: OLD_ID, newId: NEW_ID,
    oldAnchor: OLD_ANCHOR, newAnchor: NEW_ANCHOR });
}

async function facts(app: ElectronApplication) {
  return app.evaluate((_electron, groupId) => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const assignment = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseHostAssignment.js'));
    const guard = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseOwnerGuard.js'));
    const barrier = require(pathApi.join(process.cwd(), 'dist/electron/import/readwiseExecutionBarrier.js'));
    const endpoints = require(pathApi.join(process.cwd(), 'dist/electron/sync/desktopSyncGroupMemberStateSession.js'));
    return connection.runWithDatabaseConnectionOwner(() => ({
      assignment: assignment.loadReadwiseHostAssignment(),
      canRun: assignment.loadReadwiseHostAssignment().is_active,
      guard: guard.loadReadwiseOwnerGuard(groupId),
      peerIds: endpoints.loadDesktopSyncGroupMemberEndpoints(groupId)
        .map((peer: { peer_device_id: string }) => peer.peer_device_id),
      stopping: barrier.isReadwiseExecutionStopping(groupId)
    }));
  }, GROUP_ID);
}

async function startServer(session: RuntimeSession) {
  await session.firstWindow.evaluate(async () =>
    globalThis.window?.electronAPI?.invoke('enable_companion_sync'));
  await expect.poll(async () => {
    const result = await session.firstWindow.evaluate(async () =>
      globalThis.window?.electronAPI?.invoke('load_sync_group_overview'));
    return result?.server_status?.state;
  }).toBe('running');
}

// Leaves a real migration waiting on Readwise, so the old computer is busy when the stop arrives.
async function holdOldRunner(app: ElectronApplication) {
  await app.evaluate(async () => {
    const pathApi = process.getBuiltinModule('path')!;
    const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const load = (name: string) => require(pathApi.join(process.cwd(), `dist/electron/${name}.js`));
    const state = globalThis as typeof globalThis & { __t204Release?: () => void };
    const originalFetch = globalThis.fetch;
    let requested = () => undefined as void;
    const waiting = new Promise<void>((resolve) => { requested = resolve; });
    globalThis.fetch = (input, init) => new URL(String(input)).hostname !== 'readwise.io'
      ? originalFetch(input, init)
      : new Promise((resolve) => {
        state.__t204Release = () => resolve(Response.json({ count: 0, nextPageCursor: null, results: [] }));
        requested();
      });
    await load('database/connection').runWithDatabaseConnectionOwner(() => {
      const identity = load('database/readwiseRemoteIdentity');
      const now = '2026-09-10T00:00:00.000Z';
      const source = identity.createReadwiseRemoteSource(now);
      const secretRef = 'readwise-api-00000000-0000-4000-8000-000000000204.bin';
      load('import/readwiseApiSecret').writeReadwiseApiSecret(secretRef, 't204-token');
      identity.saveReadwiseConnectionState({ secretRef, state: 'connected', verifiedAt: now }, source, now);
      load('import/readwiseSourceCutoverReset').restartIncompleteReadwiseSourceCutover({
        connectionRef: source.connectionRef, sourceHost: 'Old Desktop', startedAt: now,
        policy: load('import/importManagerSettings').loadImportManagerSettings().readwiseAutoImportPolicy
      });
    });
    void load('import/readwiseApiImportRun').runReadwiseApiImport().catch(() => undefined);
    await waiting;
  });
}

async function handoffWithHeldRunner(old: RuntimeSession, candidate: DesktopSession) {
  await holdOldRunner(old.electronApp);
  await candidate.firstWindow.evaluate(() => {
    const state = globalThis as typeof globalThis & {
      __t204Handoff?: Promise<unknown>; __t204HandoffError?: string
    };
    state.__t204Handoff = globalThis.window!.electronAPI!.invoke('activate_readwise_on_this_host')
      .catch((error) => { state.__t204HandoffError = String(error); throw error; });
    void state.__t204Handoff.catch(() => undefined);
  });
  await expect.poll(async () => {
    const error = await candidate.firstWindow.evaluate(() => (globalThis as typeof globalThis & {
      __t204HandoffError?: string
    }).__t204HandoffError);
    if (error) throw new Error(`handoff failed before stop: ${error}`);
    return (await facts(old.electronApp)).stopping;
  }).toBe(true);
  expect((await facts(old.electronApp)).guard).toBeNull();
  expect((await facts(candidate.electronApp)).assignment.active_device_identity_key).toBe(OLD_ID);
  await old.electronApp.evaluate(() => (globalThis as typeof globalThis & {
    __t204Release?: () => void
  }).__t204Release?.());
  await candidate.firstWindow.evaluate(() => (globalThis as typeof globalThis & {
    __t204Handoff?: Promise<unknown>
  }).__t204Handoff);
  expect((await facts(old.electronApp)).guard).toMatchObject({ state: 'relinquished', targetId: NEW_ID });
  expect((await facts(old.electronApp)).canRun).toBe(false);
  expect((await facts(candidate.electronApp)).guard).toMatchObject({ state: 'active', ownerId: NEW_ID });
  expect((await facts(candidate.electronApp)).canRun).toBe(true);
}

test('hands off between independent runtimes only after the old runner drains', async ({ browserName }, testInfo) => {
  void browserName;
  test.info().annotations.push({ type: 'calibrated-ms', description: String(180_000) });
  const [oldPort, newPort] = await Promise.all([freePort(), freePort()]);
  const groupKey = randomBytes(32).toString('base64url');
  const oldStateRoot = testInfo.outputPath('old-state');
  const oldEnv = { ...process.env, FOLIOLE_COMPANION_SYNC_PORT: String(oldPort) };
  const newEnv = { ...process.env, FOLIOLE_COMPANION_SYNC_PORT: String(newPort),
    FOLIOLE_ELECTRON_TEST_STATE_ROOT: testInfo.outputPath('new-state') };
  let old: RuntimeSession | null = null;
  let candidate: DesktopSession | null = null;
  try {
    old = await createT178ApiAcceptanceSession(oldStateRoot, undefined, oldEnv);
    candidate = await launchDesktopSession({ env: newEnv }) as DesktopSession;
    await expectWorkspaceShell(old.firstWindow);
    await expectWorkspaceShell(candidate.firstWindow);
    await seed(old.electronApp, { groupKey, isOld: true });
    await seed(candidate.electronApp, { groupKey, isOld: false });
    expect((await facts(old.electronApp)).canRun).toBe(true);
    expect((await facts(candidate.electronApp)).canRun).toBe(false);
    await startServer(old);
    await startServer(candidate);
    await expect.poll(async () => (await facts(candidate!.electronApp)).peerIds.includes(OLD_ID),
      { timeout: 30_000 }).toBe(true);
    await handoffWithHeldRunner(old, candidate);
    const staleOwner = await old.electronApp.evaluate((_electron, oldId) => {
      const pathApi = process.getBuiltinModule('path')!;
      const require = process.getBuiltinModule('module')!.createRequire(pathApi.join(process.cwd(), 'package.json'));
      const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
      const settings = require(pathApi.join(process.cwd(), 'dist/electron/database/settingsStore.js'));
      const assignment = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseHostAssignment.js'));
      return connection.runWithDatabaseConnectionOwner(() => {
        settings.saveJsonSetting('readwise_active_host', {
          device_identity_key: oldId, epoch: 0, host_name: 'Old Desktop'
        });
        return assignment.loadReadwiseHostAssignment();
      });
    }, OLD_ID);
    expect(staleOwner).toMatchObject({ active_device_identity_key: OLD_ID, is_active: false });
    await old.close();
    old = null;
    old = await createT178ApiAcceptanceSession(oldStateRoot, undefined, oldEnv);
    await expectWorkspaceShell(old.firstWindow);
    // Group sync replaces the stale owner soon after the restart, sometimes before the first read.
    await expect.poll(async () => (await facts(old!.electronApp)).assignment.active_device_identity_key).toBe(NEW_ID);
    const restoredOld = await facts(old.electronApp);
    expect(restoredOld.guard).toMatchObject({ state: 'relinquished', targetId: NEW_ID });
    expect(restoredOld.canRun).toBe(false);
    expect((await facts(candidate.electronApp)).canRun).toBe(true);
    await mkdir(path.dirname(RECEIPT_PATH), { recursive: true });
    await writeFile(RECEIPT_PATH, JSON.stringify({ restoredOld,
      newOwner: await facts(candidate.electronApp) }, null, 2));
    await testInfo.attach('t204-two-runtime-facts', { contentType: 'application/json', path: RECEIPT_PATH });
  } finally {
    await candidate?.close();
    await old?.close();
  }
});

test('serializes simultaneous bootstrap candidates in two independent runtimes', async ({ browserName }, testInfo) => {
  void browserName;
  test.info().annotations.push({ type: 'calibrated-ms', description: String(180_000) });
  const [oldPort, newPort] = await Promise.all([freePort(), freePort()]);
  const groupKey = randomBytes(32).toString('base64url');
  const oldEnv = { ...process.env, FOLIOLE_COMPANION_SYNC_PORT: String(oldPort),
    FOLIOLE_ELECTRON_TEST_STATE_ROOT: testInfo.outputPath('race-old-state') };
  const newEnv = { ...process.env, FOLIOLE_COMPANION_SYNC_PORT: String(newPort),
    FOLIOLE_ELECTRON_TEST_STATE_ROOT: testInfo.outputPath('race-new-state') };
  let old: DesktopSession | null = null;
  let candidate: DesktopSession | null = null;
  try {
    old = await launchDesktopSession({ env: oldEnv }) as DesktopSession;
    candidate = await launchDesktopSession({ env: newEnv }) as DesktopSession;
    await seed(old.electronApp, { groupKey, isOld: true, unassigned: true });
    await seed(candidate.electronApp, { groupKey, isOld: false, unassigned: true });
    await Promise.all([startServer(old), startServer(candidate)]);
    await expect.poll(async () => (await facts(old!.electronApp)).peerIds.includes(NEW_ID)).toBe(true);
    await expect.poll(async () => (await facts(candidate!.electronApp)).peerIds.includes(OLD_ID)).toBe(true);
    const outcomes = await Promise.allSettled([old, candidate].map((session) =>
      session.firstWindow.evaluate(() => globalThis.window!.electronAPI!.invoke('activate_readwise_on_this_host'))));
    expect(outcomes.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const [oldFacts, newFacts] = await Promise.all([facts(old.electronApp), facts(candidate.electronApp)]);
    expect([oldFacts, newFacts].filter((result) => result.assignment.is_active)).toHaveLength(1);
    expect([oldFacts, newFacts].filter((result) => result.canRun)).toHaveLength(1);
    expect([oldFacts, newFacts].filter((result) => result.guard?.state === 'active')).toHaveLength(1);
  } finally {
    await candidate?.close();
    await old?.close();
  }
});
