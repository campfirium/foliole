// @vitest-environment node

// Uses real file system notifications and the real library database.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-folder-watch';

vi.mock('./ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './database/connection.js';
import { refreshExternalSearchIndexes } from './database/externalSearchCache.js';
import { loadRefreshableExternalSearchFolders, saveExternalSearchFolders } from './database/externalSearchFolders.js';
import { initializeDatabase } from './database/migrate.js';
import { createExternalFolderWatch } from './externalFolderWatch.js';
import { isRemoteExternalFolderRoot, readExternalFolderRoot, watchExternalFolderRoot } from './externalFolderWatchRoot.js';

const FOLDER_ID = 'folder-watch';
const WAIT = { interval: 100, timeout: 15_000 };

let tempRoot = '';
let libraryRoot = '';
let scans: { changes?: unknown; folderId?: string }[] = [];
let running: Promise<unknown> = Promise.resolve();
let watch: ReturnType<typeof createExternalFolderWatch>;

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-folder-watch-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  libraryRoot = path.join(tempRoot, 'library');
  initializeDatabase();
  await writeDocument('alpha.md', 'alpha body');
  await writeDocument('nested/gamma.md', 'gamma body');
  saveExternalSearchFolders([{
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: null,
    excluded_dirs: [],
    folder_path: libraryRoot,
    id: FOLDER_ID
  }]);
  scans = [];
  watch = createExternalFolderWatch({
    isRemoteRoot: isRemoteExternalFolderRoot,
    loadTargets: async () => loadRefreshableExternalSearchFolders(),
    readRoot: readExternalFolderRoot,
    scan: (request) => {
      scans.push(request);
      running = refreshExternalSearchIndexes(request.folderId, request.changes ? { changes: request.changes } : {});
      return running;
    },
    watch: watchExternalFolderRoot
  });
  await watch.reconcile();
  await running;
});

afterEach(async () => {
  await watch.stop();
  await running;
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeDocument(relativePath: string, content: string) {
  const filePath = path.join(libraryRoot, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

function present() {
  return Object.fromEntries(openDatabaseConnection().driver.queryAll<{ content: string; relative_path: string }>(
    'SELECT relative_path, content FROM external_documents WHERE folder_id = ? AND is_present = 1', [FOLDER_ID]
  ).map((row) => [row.relative_path, row.content]));
}

const expectPresent = (expected: Record<string, string>) =>
  vi.waitFor(() => expect(present()).toEqual(expected), WAIT);

it('follows additions, edits, renames and deletions made while it is running', async () => {
  expect(present()).toEqual({ 'alpha.md': 'alpha body', 'nested/gamma.md': 'gamma body' });

  await writeDocument('new/epsilon.md', 'epsilon body');
  await writeDocument('alpha.md', 'alpha body, edited');
  await expectPresent({ 'alpha.md': 'alpha body, edited', 'nested/gamma.md': 'gamma body', 'new/epsilon.md': 'epsilon body' });

  await fs.rename(path.join(libraryRoot, 'nested'), path.join(libraryRoot, 'moved'));
  await fs.rm(path.join(libraryRoot, 'new'), { recursive: true });
  await expectPresent({ 'alpha.md': 'alpha body, edited', 'moved/gamma.md': 'gamma body' });

  // Everything after the first pass came from reported paths.
  expect(scans.slice(1).every((request) => request.changes)).toBe(true);
}, 60_000);

it('catches up on changes made while nothing was watching', async () => {
  await watch.stop();
  await writeDocument('offline.md', 'written while closed');
  await fs.rm(path.join(libraryRoot, 'alpha.md'));

  await watch.reconcile();

  await expectPresent({ 'nested/gamma.md': 'gamma body', 'offline.md': 'written while closed' });
}, 60_000);

it('keeps the documents while the folder is away', async () => {
  const away = path.join(tempRoot, 'unplugged');
  await fs.rename(libraryRoot, away);
  // The report of the root itself is not guaranteed on every platform; waking up checks it as well.
  await watch.reconcile();
  await running.catch(() => undefined);

  expect(present()).toEqual({ 'alpha.md': 'alpha body', 'nested/gamma.md': 'gamma body' });
}, 60_000);
