import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';

import { expect, type ElectronApplication } from '@playwright/test';

import {
  acquireMacosHiddenCredentialSessionLock,
  resolveMacosHiddenCredentialSession
} from '../../../scripts/desktop/macos-hidden-electron-credential-session.mjs';
import { prepareMacosHiddenElectronRuntime } from '../../../scripts/desktop/macos-hidden-electron-runtime.mjs';
import { launchDesktopSession } from '../../../scripts/desktop/playwright-desktop-harness.mjs';

import type { DesktopSession } from './fixtures';

export type T178AcceptanceSession = Pick<DesktopSession, 'close' | 'electronApp' | 'firstWindow'>;

async function waitForStartupServices(app: ElectronApplication) {
  await expect.poll(() => app.evaluate(async () => {
    const require = process.getBuiltinModule('module')!.createRequire(`${process.cwd()}/package.json`);
    const boot = require(`${process.cwd()}/dist/electron/ipc/boot.js`);
    const fs = process.getBuiltinModule('fs/promises')!;
    const events = await fs.readFile(boot.resolveBootArtifactPaths().eventLogPath, 'utf8').catch(() => '');
    return events.split('\n').filter(Boolean).some((line: string) => {
      const event = JSON.parse(line);
      return event.pid === process.pid && event.stage === 'startup_followup_tasks_started';
    });
  })).toBe(true);
}

async function launchMacosSession(
  executablePath: string, stateRoot: string, mainPath: string, env: NodeJS.ProcessEnv
): Promise<T178AcceptanceSession> {
  const runtime = prepareMacosHiddenElectronRuntime({ appRoot: process.cwd(), env: process.env });
  const credential = resolveMacosHiddenCredentialSession(process.cwd(), runtime.runtimeFingerprint, stateRoot);
  const release = acquireMacosHiddenCredentialSessionLock(credential);
  const { _electron } = await import('playwright');
  const rendererUrl = pathToFileURL(path.resolve('dist/desktop/index.html')).toString();
  const electronApp = await _electron.launch({
    args: [credential.bootstrapPath], cwd: process.cwd(), executablePath,
    env: {
      ...env, ELECTRON_RENDERER_URL: rendererUrl, FOLIOLE_ALLOW_PARALLEL_INSTANCE: '1',
      FOLIOLE_DISABLE_HARDWARE_ACCELERATION: '1', FOLIOLE_DISABLE_IN_APP_RELAUNCH: '1',
      FOLIOLE_ELECTRON_NATIVE_HIDDEN: '1', FOLIOLE_ELECTRON_TEST_STATE_ROOT: stateRoot,
      FOLIOLE_HIDDEN_CREDENTIAL_APP_NAME: credential.appName,
      FOLIOLE_HIDDEN_CREDENTIAL_MAIN_PATH: mainPath,
      FOLIOLE_LIBRARY_HOME: path.join(stateRoot, 'library'),
      FOLIOLE_SESSION_DATA_PATH: credential.userDataPath, FOLIOLE_SKIP_STARTUP_WINDOW_STATE: '1',
      FOLIOLE_USER_DATA_PATH: credential.userDataPath, FOLIOLE_WORKDIR: stateRoot
    },
    timeout: 90_000
  });
  const firstWindow = await electronApp.firstWindow({ timeout: 30_000 });
  await firstWindow.waitForURL(rendererUrl, { timeout: 30_000 });
  await firstWindow.waitForFunction(() => globalThis.__FOLIOLE_APP_READY_REPORTED__ === true);
  // Await the same process's startup services before tests mutate its initially empty library.
  await waitForStartupServices(electronApp);
  return {
    close: async () => {
      try { await electronApp.close(); } finally { release(); runtime.cleanup(); }
    },
    electronApp,
    firstWindow
  };
}

export async function createT178ApiAcceptanceSession(
  stateRoot: string, mainPath = path.resolve('dist/electron/main.js'), env: NodeJS.ProcessEnv = process.env
) {
  if (process.platform !== 'darwin') {
    return launchDesktopSession({ env: { ...env, FOLIOLE_ELECTRON_TEST_STATE_ROOT: stateRoot } }) as
      Promise<T178AcceptanceSession>;
  }
  const runtime = prepareMacosHiddenElectronRuntime({ appRoot: process.cwd(), env: process.env });
  const executablePath = runtime.executablePath;
  runtime.cleanup();
  return launchMacosSession(executablePath, stateRoot, mainPath, env);
}

export async function seedCompletedReadwiseApiMode(
  app: ElectronApplication,
  completedAt = '2026-09-15T00:00:00.000Z'
) {
  await app.evaluate(async (_electron, timestamp) => {
    // The inspector can interrupt a running query; leave that stack before touching the database.
    await new Promise((resolve) => setImmediate(resolve));
    const moduleApi = process.getBuiltinModule('module');
    const pathApi = process.getBuiltinModule('path');
    if (!moduleApi || !pathApi) throw new Error('Node built-ins unavailable.');
    const require = moduleApi.createRequire(pathApi.join(process.cwd(), 'package.json'));
    const connection = require(pathApi.join(process.cwd(), 'dist/electron/database/connection.js'));
    const host = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseHostAssignment.js'));
    const cutover = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseSourceCutover.js'));
    const cutoverContract = require(pathApi.join(process.cwd(), 'dist/lib/core/readwise/readwiseSourceCutover.js'));
    const sourceMode = require(pathApi.join(process.cwd(), 'dist/electron/database/readwiseSourceMode.js'));
    await connection.runWithDatabaseConnectionOwner(() => {
      host.activateReadwiseOnThisHost();
      const sourceHost = host.loadReadwiseHostAssignment().current_host_name;
      cutover.writeReadwiseSourceCutover({
        annotations: [], cohortDocumentIds: [], completedAt: timestamp,
        completionVersion: cutoverContract.READWISE_SOURCE_CUTOVER_COMPLETION_VERSION,
        documents: [], retiredNodeIds: [], sourceHost, startedAt: timestamp, status: 'api'
      });
      sourceMode.writeReadwiseSourceMode(
        connection.openDatabaseConnection().driver,
        'api',
        timestamp,
        { batchId: null, completedAt: timestamp, sourceHost, startedAt: timestamp }
      );
    });
  }, completedAt);
}
