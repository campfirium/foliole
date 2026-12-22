// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

let root = os.tmpdir();

vi.mock('electron', () => ({
  app: { getPath: () => root, getVersion: () => '0.0.0', getName: () => 'test', isPackaged: false, on: () => undefined },
  BrowserWindow: { getAllWindows: () => [], getFocusedWindow: () => null, fromWebContents: () => null },
  clipboard: { readText: () => 'test-token' },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value),
    decryptString: (value: Buffer) => value.toString()
  }
}));
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: root, app_cache_dir: path.join(root, 'cache'),
    app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs')
  })
}));

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { reconcileAutomaticDatabaseBackups } from '../database/backupRestore.js';
import { closeDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { prepareReadwiseIdentityBindingsForCutover } from '../import/readwiseIdentityBindingPreview.js';

import { handleStorageCommand } from './storageCommands.js';

/** Other work holds the library connection without a gap until the call has settled. */
async function whileDatabaseStaysBusy<T>(call: () => T | Promise<T>) {
  let stop = false;
  const compete = async () => {
    while (!stop) await runWithDatabaseConnectionOwner(() => sleep(1));
  };
  const competitors = [compete(), compete()];
  try {
    return await call();
  } finally {
    stop = true;
    await Promise.all(competitors);
  }
}

const command = (name: string, args: Record<string, unknown> = {}) =>
  whileDatabaseStaysBusy(() => handleStorageCommand(name, args));

describe('internally coordinated storage commands while the database is busy', () => {
  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-owner-'));
    vi.stubGlobal('fetch', async () => new Response(null, { status: 204 }));
    initializeDatabase();
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    closeDatabaseConnection();
    await fs.rm(root, { recursive: true, force: true });
  });

  it('activates Readwise on this device', async () => {
    await expect(command(NATIVE_COMMANDS.activateReadwiseOnThisHost)).resolves.toBeDefined();
  });

  it('connects the Readwise API from the clipboard', async () => {
    await expect(command(NATIVE_COMMANDS.connectReadwiseApiFromClipboard, { connection_intent: 'migration' }))
      .resolves.toMatchObject({ status: 'connected' });
  });

  it('previews Readwise identity bindings', async () => {
    await expect(command(NATIVE_COMMANDS.previewReadwiseIdentityBindings))
      .resolves.toMatchObject({ status: 'source_mode_mismatch' });
    const fetchImpl = async () => Response.json({ results: [], nextPageCursor: null });
    await expect(whileDatabaseStaysBusy(() => prepareReadwiseIdentityBindingsForCutover({ fetchImpl, minIntervalMs: 0 })))
      .resolves.toMatchObject({ bindings: [] });
  });

  it('backs the database up', async () => {
    await expect(command(NATIVE_COMMANDS.backupSqliteDatabase, { destinationPath: null }))
      .resolves.toMatchObject({ destinationPath: expect.any(String) });
  });

  it('reconciles automatic backups', async () => {
    await expect(whileDatabaseStaysBusy(() => reconcileAutomaticDatabaseBackups())).resolves.toBeDefined();
  });
});
