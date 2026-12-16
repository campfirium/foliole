// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-local-file-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { refreshExternalSearchIndexes } from './externalSearchCache.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { indexExternalSearchForTests, searchExternalDocuments } from './externalSearchIndex.testSupport.js';
import { listLocalFiles, readLocalFile, removeLocalFiles, saveLocalFile } from './localFiles.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-local-files-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('reads recent local file metadata without storing a content mirror', async () => {
  const filePath = path.join(tempRoot, 'note.md');
  await fs.writeFile(filePath, '![Cover](images/cover.png)', 'utf8');

  const result = await readLocalFile(filePath);

  expect(result).toMatchObject({ absolutePath: filePath, content: '![Cover](images/cover.png)', status: 'ready', title: 'note.md' });
  expect(listLocalFiles()[0]).toMatchObject({ absolutePath: filePath, title: 'note.md' });
  expect(openDatabaseConnection().sqlite.prepare('PRAGMA table_info(local_files)').all())
    .not.toEqual(expect.arrayContaining([expect.objectContaining({ name: 'content' })]));
});

it('waits for coordinated database work before storing opened file metadata', async () => {
  const filePath = path.join(tempRoot, 'coordinated.md');
  await fs.writeFile(filePath, '# Coordinated', 'utf8');
  let releaseOwner!: () => void;
  let reportOwnerReady!: () => void;
  const ownerReady = new Promise<void>((resolve) => { reportOwnerReady = resolve; });
  const release = new Promise<void>((resolve) => { releaseOwner = resolve; });
  const port = createBetterSqliteDbPort(openDatabaseConnection().sqlite, { name: 'local-files-test' });
  const ownedTransaction = port.transaction(async () => {
    reportOwnerReady();
    await release;
  });
  await ownerReady;

  const readPromise = readLocalFile(filePath);
  let readSettled = false;
  void readPromise.then(() => { readSettled = true; }, () => { readSettled = true; });
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(readSettled).toBe(false);
  releaseOwner();
  await ownedTransaction;

  await expect(readPromise).resolves.toMatchObject({ absolutePath: filePath, status: 'ready' });
});

function indexedContents() {
  return openDatabaseConnection().driver.queryAll<{ content: string }>('SELECT content FROM search.external_search')
    .map((row) => row.content);
}

it('keeps a vanished file listed and searchable until opening it fails', async () => {
  const filePath = path.join(tempRoot, 'temporary.md');
  await fs.writeFile(filePath, '# Temporary', 'utf8');
  await readLocalFile(filePath);
  indexExternalSearchForTests();

  await fs.rm(filePath);

  expect(listLocalFiles()).toEqual([expect.objectContaining({ absolutePath: filePath, missingAt: null })]);
  expect(indexedContents()).toEqual(['# Temporary']);

  await expect(readLocalFile(filePath)).resolves.toMatchObject({ status: 'missing' });
  expect(listLocalFiles()).toEqual([expect.objectContaining({ absolutePath: filePath, missingAt: expect.any(String) })]);
  expect(searchExternalDocuments('Temporary')).toEqual([]);

  await fs.writeFile(filePath, '# Temporary', 'utf8');
  await readLocalFile(filePath);
  expect(searchExternalDocuments('Temporary')).toHaveLength(1);
});

it('does not list a file that was never opened successfully', async () => {
  await expect(readLocalFile(path.join(tempRoot, 'absent.md'))).resolves.toMatchObject({ status: 'missing' });
  expect(listLocalFiles()).toEqual([]);
});

it('removes chosen files from the list and from search without touching them on disk', async () => {
  const first = path.join(tempRoot, 'first.md');
  const second = path.join(tempRoot, 'second.md');
  await fs.writeFile(first, 'Removalfirstmarker', 'utf8');
  await fs.writeFile(second, 'Removalsecondmarker', 'utf8');
  await readLocalFile(first);
  await readLocalFile(second);
  indexExternalSearchForTests();

  removeLocalFiles([first]);
  expect(listLocalFiles().map((file) => file.absolutePath)).toEqual([second]);
  expect(searchExternalDocuments('removalfirstmarker')).toEqual([]);
  expect(searchExternalDocuments('removalsecondmarker')).toHaveLength(1);

  removeLocalFiles(null);
  expect(listLocalFiles()).toEqual([]);
  expect(searchExternalDocuments('removalsecondmarker')).toEqual([]);
  await expect(fs.readFile(first, 'utf8')).resolves.toBe('Removalfirstmarker');
  await expect(fs.readFile(second, 'utf8')).resolves.toBe('Removalsecondmarker');
});

it('saves through mtime and size guards so external edits become conflicts', async () => {
  const filePath = path.join(tempRoot, 'guarded.md');
  await fs.writeFile(filePath, 'original', 'utf8');
  const opened = await readLocalFile(filePath);
  expect(opened.status).toBe('ready');

  await fs.writeFile(filePath, 'external change', 'utf8');
  await expect(saveLocalFile({
    content: 'my change',
    expectedFileSize: opened.status === 'ready' ? opened.fileSize : null,
    expectedModifiedAt: opened.status === 'ready' ? opened.modifiedAt : null,
    path: filePath
  })).resolves.toMatchObject({ status: 'conflict' });

  await expect(saveLocalFile({ content: 'my change', force: true, path: filePath })).resolves.toMatchObject({ status: 'saved' });
  await expect(fs.readFile(filePath, 'utf8')).resolves.toBe('my change');
});

it('indexes opened local documents without storing content in local_files', async () => {
  const filePath = path.join(tempRoot, 'searchable.md');
  await fs.writeFile(filePath, '# Local\nSearchable local-only marker', 'utf8');

  await readLocalFile(filePath);

  expect(searchExternalDocuments('local-only')).toEqual([
    expect.objectContaining({
      externalMatch: expect.objectContaining({ absolutePath: filePath }),
      title: 'searchable.md'
    })
  ]);
});

it('keeps opened local documents searchable after a restart', async () => {
  const filePath = path.join(tempRoot, 'restart.md');
  await fs.writeFile(filePath, '# Local\nRestartsurvivormarker', 'utf8');
  await readLocalFile(filePath);

  closeDatabaseConnection();
  initializeDatabase();

  expect(searchExternalDocuments('restartsurvivormarker')).toEqual([
    expect.objectContaining({ externalMatch: expect.objectContaining({ absolutePath: filePath }) })
  ]);
});

it('updates the local document search index after save', async () => {
  const filePath = path.join(tempRoot, 'indexed.md');
  await fs.writeFile(filePath, '# Local\nObsoletecontentmarker', 'utf8');
  const opened = await readLocalFile(filePath);
  expect(opened.status).toBe('ready');

  await saveLocalFile({
    content: '# Local\nNew searchable marker',
    expectedFileSize: opened.status === 'ready' ? opened.fileSize : null,
    expectedModifiedAt: opened.status === 'ready' ? opened.modifiedAt : null,
    path: filePath
  });

  expect(searchExternalDocuments('new searchable')).toEqual([
    expect.objectContaining({ externalMatch: expect.objectContaining({ absolutePath: filePath }) })
  ]);
  expect(searchExternalDocuments('obsoletecontentmarker')).toEqual([]);
});

it('can save local file edits without refreshing the search index on the autosave path', async () => {
  const filePath = path.join(tempRoot, 'autosave-index.md');
  await fs.writeFile(filePath, '# Local\nOld autosave marker', 'utf8');
  const opened = await readLocalFile(filePath);
  expect(opened.status).toBe('ready');
  indexExternalSearchForTests();

  await saveLocalFile({
    content: '# Local\nNew autosave marker',
    expectedFileSize: opened.status === 'ready' ? opened.fileSize : null,
    expectedModifiedAt: opened.status === 'ready' ? opened.modifiedAt : null,
    path: filePath,
    updateSearchIndex: false
  });

  expect(await fs.readFile(filePath, 'utf8')).toBe('# Local\nNew autosave marker');
  // Saving itself writes no index; the queued background round picks the file up later.
  expect(indexedContents()).toEqual(['# Local\nOld autosave marker']);
  expect(searchExternalDocuments('new autosave')).toHaveLength(1);
});

it.each([[true, 'new folder marker'], [false, 'old folder marker']])(
  'keeps the stored text of a configured folder file in step with saves (refresh %s)',
  async (updateSearchIndex, stored) => {
    const folderPath = path.join(tempRoot, 'folder');
    const filePath = path.join(folderPath, 'kept.md');
    await fs.mkdir(folderPath, { recursive: true });
    await fs.writeFile(filePath, 'old folder marker', 'utf8');
    saveExternalSearchFolders([{ attachment_mode: 'document_relative_first_then_fixed_root', attachment_root_path: null,
      excluded_dirs: [], folder_path: folderPath, id: 'kept-folder' }]);
    await refreshExternalSearchIndexes('kept-folder');
    const opened = await readLocalFile(filePath);
    await saveLocalFile({ content: 'new folder marker', path: filePath, updateSearchIndex,
      expectedFileSize: opened.status === 'ready' ? opened.fileSize : null,
      expectedModifiedAt: opened.status === 'ready' ? opened.modifiedAt : null });

    expect(searchExternalDocuments(stored)).toEqual([
      expect.objectContaining({ externalMatch: expect.objectContaining({ absolutePath: filePath, sourceKind: 'external' }) })
    ]);

    await fs.rm(filePath);
    await readLocalFile(filePath);
    expect(searchExternalDocuments(stored)).toEqual([]);
  });

it('finds local documents by combining split Chinese search terms', async () => {
  const filePath = path.join(tempRoot, 'combined-cjk.md');
  const partialPath = path.join(tempRoot, 'partial-cjk.md');
  await fs.writeFile(filePath, '哈哈哈哈一二三', 'utf8');
  await fs.writeFile(partialPath, '哈哈哈哈但是没有后半段', 'utf8');

  await readLocalFile(filePath);
  await readLocalFile(partialPath);

  const resultIds = searchExternalDocuments('哈哈哈哈 一二三').map((result) => result.id);
  expect(resultIds).toContain(filePath);
  expect(resultIds).not.toContain(partialPath);
});
