// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-ipc-external-rebuild';

vi.mock('electron', () => ({
  BrowserWindow: { fromWebContents: vi.fn(() => null), getFocusedWindow: vi.fn(() => null), getAllWindows: () => [] },
  app: { getVersion: () => '1.0.0', on: vi.fn(), removeListener: vi.fn() },
  shell: { openExternal: vi.fn().mockResolvedValue(undefined) }
}));
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('../database/databaseReadiness.js', () => ({ waitForDatabaseReady: vi.fn() }));
vi.mock('./menu.js', () => ({ syncAppMenuState: vi.fn() }));
vi.mock('./boot.js', () => ({ appendBootEvent: vi.fn(async () => undefined), bootReport: vi.fn() }));
vi.mock('../externalSearchBackgroundRefreshRuntime.js', () => ({ notifyExternalSearchFoldersChanged: vi.fn() }));

import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { closeExternalSearchCacheDatabase } from '../database/externalSearchCacheDatabase.js';
import { saveExternalSearchFolders } from '../database/externalSearchFolders.js';
import { initializeDatabase } from '../database/migrate.js';

import { handleInvokeRequest } from './commands.js';

const FOLDER_ID = 'folder-rebuild';
const DOCUMENT_COUNT = 120;

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-ipc-external-rebuild-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  const libraryRoot = path.join(tempRoot, 'library');
  initializeDatabase();
  await fs.mkdir(libraryRoot, { recursive: true });
  for (let index = 0; index < DOCUMENT_COUNT; index += 1) {
    await fs.writeFile(path.join(libraryRoot, `doc-${index}.md`), `# Doc ${index}\n\nbody ${index}`, 'utf8');
  }
  saveExternalSearchFolders([{
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: null,
    excluded_dirs: [],
    folder_path: libraryRoot,
    id: FOLDER_ID
  }]);
});

afterEach(async () => {
  closeExternalSearchCacheDatabase();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function countDocuments() {
  return (openDatabaseConnection().sqlite.prepare(
    'SELECT COUNT(*) AS count FROM external_documents WHERE folder_id = ?'
  ).get(FOLDER_ID) as { count: number }).count;
}

function folderStatus() {
  return (openDatabaseConnection().sqlite.prepare(
    'SELECT status FROM external_search_folders WHERE id = ?'
  ).get(FOLDER_ID) as { status: string }).status;
}

it('serves a folder removal while a manual rescan is still running', async () => {
  let rescanFinished = false;
  const rescan = handleInvokeRequest({
    command: NATIVE_COMMANDS.rebuildExternalSearchIndex, args: { folder_id: FOLDER_ID }
  }).then(() => { rescanFinished = true; });

  await handleInvokeRequest({ command: NATIVE_COMMANDS.removeExternalSearchFolder, args: { folder_id: FOLDER_ID } });
  const finishedBeforeRemoval = rescanFinished;
  await rescan;

  expect(finishedBeforeRemoval).toBe(false);
  expect(countDocuments()).toBe(0);
});

it('indexes every document of a manual rescan', async () => {
  await handleInvokeRequest({ command: NATIVE_COMMANDS.rebuildExternalSearchIndex, args: { folder_id: FOLDER_ID } });

  expect(countDocuments()).toBe(DOCUMENT_COUNT);
});

it('stops a manual rescan on request and keeps the folder', async () => {
  const rescan = handleInvokeRequest({
    command: NATIVE_COMMANDS.rebuildExternalSearchIndex, args: { folder_id: FOLDER_ID }
  });

  await vi.waitFor(() => expect(folderStatus()).toBe('indexing'), { interval: 1 });
  await handleInvokeRequest({ command: NATIVE_COMMANDS.cancelExternalSearchScan, args: { folder_id: FOLDER_ID } });

  await expect(rescan).resolves.toMatchObject([{ id: FOLDER_ID, indexed_at: null, status: 'idle' }]);
});
