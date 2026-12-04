// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-search-scan';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { refreshExternalSearchIndexes } from './externalSearchCache.js';
import { closeExternalSearchCacheDatabase, openExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { loadExternalSearchFolders, saveExternalSearchFolders } from './externalSearchFolders.js';
import { searchExternalDocuments } from './externalSearchIndex.testSupport.js';
import { initializeDatabase } from './migrate.js';

const FOLDER_ID = 'folder-scan';
const canRevokeAccess = process.platform !== 'win32' && process.getuid?.() !== 0;

let tempRoot = '';
let libraryRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-search-scan-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  libraryRoot = path.join(tempRoot, 'library');
  initializeDatabase();
  await writeDocument('alpha.md', 'alpha body');
  await writeDocument('beta.md', 'beta body');
  await writeDocument('nested/gamma.md', 'gamma body');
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
  await fs.chmod(path.join(libraryRoot, 'nested'), 0o755).catch(() => undefined);
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeDocument(relativePath: string, content: string, modifiedAt = '2026-04-21T01:00:00.000Z') {
  const filePath = path.join(libraryRoot, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
  await fs.utimes(filePath, new Date(modifiedAt), new Date(modifiedAt));
}

function folderState() {
  return loadExternalSearchFolders().find((folder) => folder.id === FOLDER_ID);
}

function presentPaths() {
  return openDatabaseConnection().driver.queryAll<{ relative_path: string }>(
    'SELECT relative_path FROM external_documents WHERE folder_id = ? AND is_present = 1 ORDER BY relative_path',
    [FOLDER_ID]
  ).map((row) => row.relative_path);
}

function snapshotDocuments() {
  const driver = openDatabaseConnection().driver;
  const cache = openExternalSearchCacheDatabase();
  return {
    cache: cache.prepare('SELECT * FROM external_search_documents ORDER BY absolute_path').all(),
    index: cache.prepare('SELECT rowid, absolute_path FROM external_search_fts ORDER BY absolute_path').all(),
    library: driver.queryAll('SELECT * FROM external_documents ORDER BY document_id'),
    sync: driver.queryAll(`SELECT * FROM sync_object_state WHERE object_type = 'external_document' ORDER BY object_id`)
  };
}

const nextMillisecond = () => new Promise((resolve) => setTimeout(resolve, 5));
const matches = (query: string) => searchExternalDocuments(query).map((item) => item.externalMatch?.relativePath);

it.skipIf(!canRevokeAccess)('keeps the folder usable when one file cannot be read, and retries it later', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  await writeDocument('beta.md', 'beta revised body', '2026-04-21T02:00:00.000Z');
  await writeDocument('delta.md', 'delta body');
  await fs.chmod(path.join(libraryRoot, 'beta.md'), 0o000);

  await refreshExternalSearchIndexes(FOLDER_ID);

  expect(folderState()).toMatchObject({ document_count: 4, status: 'ready' });
  expect(folderState()?.last_error).toContain('beta.md');
  expect(presentPaths()).toEqual(['alpha.md', 'beta.md', 'delta.md', 'nested/gamma.md']);
  expect(matches('delta')).toContain('delta.md');
  expect(matches('revised')).toEqual([]);

  await fs.chmod(path.join(libraryRoot, 'beta.md'), 0o644);
  await refreshExternalSearchIndexes(FOLDER_ID);

  expect(folderState()).toMatchObject({ document_count: 4, last_error: null, status: 'ready' });
  expect(matches('revised')).toContain('beta.md');
});

it.skipIf(!canRevokeAccess)('marks nothing missing when the folder cannot be fully listed', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  await fs.chmod(path.join(libraryRoot, 'nested'), 0o000);

  await refreshExternalSearchIndexes(FOLDER_ID);

  expect(folderState()).toMatchObject({ document_count: 3, status: 'error' });
  expect(presentPaths()).toEqual(['alpha.md', 'beta.md', 'nested/gamma.md']);
});

it('keeps committed documents after cancellation and finishes on the next refresh', async () => {
  const controller = new AbortController();

  await expect(refreshExternalSearchIndexes(FOLDER_ID, {
    documentChunkSize: 1,
    scanBatchDocumentLimit: 1,
    taskContext: {
      progress: (event) => {
        if (event.message === 'wrote external search upsert chunk') controller.abort();
      },
      signal: controller.signal
    }
  })).rejects.toThrow('AbortError');

  expect(presentPaths()).toHaveLength(1);
  expect(folderState()?.status).not.toBe('error');

  await refreshExternalSearchIndexes(FOLDER_ID);

  expect(presentPaths()).toEqual(['alpha.md', 'beta.md', 'nested/gamma.md']);
  expect(folderState()).toMatchObject({ document_count: 3, status: 'ready' });
});

it('writes nothing further for a deleted file on later refreshes', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  await fs.rm(path.join(libraryRoot, 'beta.md'));
  await refreshExternalSearchIndexes(FOLDER_ID);
  const afterDeletion = snapshotDocuments();

  await nextMillisecond();
  await refreshExternalSearchIndexes(FOLDER_ID);
  await refreshExternalSearchIndexes(FOLDER_ID, { forceRead: true });

  expect(snapshotDocuments()).toEqual(afterDeletion);
});

it('restores a file that reappears unchanged', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  await fs.rm(path.join(libraryRoot, 'beta.md'));
  await refreshExternalSearchIndexes(FOLDER_ID);
  await writeDocument('beta.md', 'beta body');

  await refreshExternalSearchIndexes(FOLDER_ID);

  expect(presentPaths()).toContain('beta.md');
  expect(matches('beta')).toEqual(['beta.md']);
  expect(openDatabaseConnection().driver.queryOne(
    `SELECT deleted_at FROM sync_object_state WHERE object_type = 'external_document' AND object_id = ?`,
    [`${FOLDER_ID}:beta.md`]
  )).toMatchObject({ deleted_at: null });
});

it('rereads everything on a manual rescan but writes only what differs', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  const before = snapshotDocuments();
  await nextMillisecond();

  await refreshExternalSearchIndexes(FOLDER_ID, { forceRead: true });

  expect(snapshotDocuments()).toEqual(before);

  // Same size and modification time: only a forced read can notice the change.
  await writeDocument('beta.md', 'BETA BODY');
  await refreshExternalSearchIndexes(FOLDER_ID, { forceRead: true });

  expect(searchExternalDocuments('beta')[0]?.excerpt).toContain('BETA');
});

it('records a new modification time without reindexing or resyncing an unchanged file', async () => {
  await refreshExternalSearchIndexes(FOLDER_ID);
  const before = snapshotDocuments();
  await writeDocument('beta.md', 'beta body', '2026-04-22T00:00:00.000Z');

  await refreshExternalSearchIndexes(FOLDER_ID);

  const after = snapshotDocuments();
  expect(after.index).toEqual(before.index);
  expect(after.sync).toEqual(before.sync);
  expect(searchExternalDocuments('beta')[0]?.updatedAt).toBe('2026-04-22T00:00:00.000Z');
  expect(openDatabaseConnection().driver.queryOne(
    'SELECT source_modified_at FROM external_documents WHERE document_id = ?', [`${FOLDER_ID}:beta.md`]
  )).toMatchObject({ source_modified_at: '2026-04-22T00:00:00.000Z' });
});
