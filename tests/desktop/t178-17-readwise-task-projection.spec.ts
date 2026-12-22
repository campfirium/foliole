import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import type { ElectronApplication, Locator } from '@playwright/test';

import { expect, test } from './harness/fixtures';
import { expectWorkspaceShell, openSettingsCategory } from './harness/settings';
import {
  createT178ApiAcceptanceSession,
  seedCompletedReadwiseApiMode,
  type T178AcceptanceSession
} from './harness/t178ApiAcceptanceSession';

const ARTIFACT_DIR = path.resolve('.tmp/artifacts/desktop-acceptance/t178-17');

async function seedConnection(app: ElectronApplication) {
  await app.evaluate(async () => {
    await new Promise((resolve) => setImmediate(resolve));
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const host = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseHostAssignment.js'));
    const remoteIdentity = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseRemoteIdentity.js'));
    const secret = require(pathApi.join(process.cwd(), 'dist/electron/import/readwiseApiSecret.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      host.activateReadwiseOnThisHost();
      const source = remoteIdentity.createReadwiseRemoteSource('2026-09-10T00:00:00.000Z');
      const secretRef = 'readwise-api-00000000-0000-4000-8000-000000000017.bin';
      secret.writeReadwiseApiSecret(secretRef, 't178-17-token');
      remoteIdentity.saveReadwiseConnectionState({
        secretRef, state: 'connected', verifiedAt: '2026-09-10T00:00:00.000Z'
      }, source, '2026-09-10T00:00:00.000Z');
    });
  });
}

/** Every request waits while a round is held, so the worker stays running whichever endpoint it asks first. */
async function installWorkerFixture(app: ElectronApplication) {
  await app.evaluate(() => {
    const runtime = globalThis as typeof globalThis & {
      __t17817Blocked?: boolean;
      __t17817Hold?: Promise<void>;
    };
    runtime.fetch = async () => {
      if (runtime.__t17817Hold) {
        runtime.__t17817Blocked = true;
        await runtime.__t17817Hold;
      }
      return Response.json({ nextPageCursor: null, results: [] });
    };
  });
}

async function startWorker(app: ElectronApplication) {
  await app.evaluate(async () => {
    await new Promise((resolve) => setImmediate(resolve));
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const apiImport = require(pathApi.join(process.cwd(), 'dist/electron/import/readwiseApiImportRun.js'));
    const runtime = globalThis as typeof globalThis & {
      __t17817Blocked?: boolean; __t17817Hold?: Promise<void> | undefined;
      __t17817Release?: () => void; __t17817Run?: Promise<unknown>;
    };
    runtime.__t17817Blocked = false;
    runtime.__t17817Hold = new Promise((resolve) => { runtime.__t17817Release = resolve; });
    await connection.runWithDatabaseConnectionOwner(() => undefined);
    runtime.__t17817Run = apiImport.runReadwiseApiImport({
      dependencies: { fetchImpl: runtime.fetch, minIntervalMs: 0 }, trigger: 'manual'
    });
  });
  await expect.poll(() => app.evaluate(() =>
    Boolean((globalThis as typeof globalThis & { __t17817Blocked?: boolean }).__t17817Blocked)
  )).toBe(true);
}

async function finishWorker(app: ElectronApplication) {
  await app.evaluate(async () => {
    const runtime = globalThis as typeof globalThis & {
      __t17817Hold?: Promise<void> | undefined; __t17817Release?: () => void; __t17817Run?: Promise<unknown>;
    };
    runtime.__t17817Release?.();
    runtime.__t17817Hold = undefined;
    await runtime.__t17817Run;
  });
}

test('projects a running sync worker onto the sync action', async ({ browserName }) => {
  void browserName;
  test.info().annotations.push({ type: 'calibrated-ms', description: String(120_000) });
  const stateRoot = await mkdtemp(path.join(os.tmpdir(), 'foliole-t178-17-'));
  let session: T178AcceptanceSession | null = null;
  try {
    session = await createT178ApiAcceptanceSession(stateRoot);
    await installWorkerFixture(session.electronApp);
    await seedCompletedReadwiseApiMode(session.electronApp);
    await seedConnection(session.electronApp);
    await mkdir(ARTIFACT_DIR, { recursive: true });

    let settings!: Locator;
    for (const round of [1, 2]) {
      await startWorker(session.electronApp);
      // Opening the page mid-run has to pick the running worker up from the main process.
      await session.firstWindow.reload();
      await expectWorkspaceShell(session.firstWindow);
      settings = await openSettingsCategory(session.firstWindow, 'ReadwiseReader');
      await expect(settings.getByRole('button', { name: /^(Syncing…|正在同步…)$/ })).toBeDisabled();
      await settings.screenshot({ path: path.join(ARTIFACT_DIR, `running-${round}.png`) });
      await finishWorker(session.electronApp);
      await expect(settings.getByRole('button', { name: /^(Sync now|立即同步)$/ })).toBeEnabled();
    }
    await expect(settings.getByText(/^(First sync:|首次同步：|Routine sync:|日常同步：)/)).toHaveCount(0);
    await settings.screenshot({ path: path.join(ARTIFACT_DIR, 'completed.png') });
  } finally {
    await session?.close().catch(() => undefined);
    await rm(stateRoot, { force: true, recursive: true });
  }
});
