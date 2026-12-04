// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-folder-changes';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import type { ExternalFolderChange } from './externalFolderScan.js';
import { refreshExternalSearchIndexes } from './externalSearchCache.js';
import { loadExternalSearchFolders, saveExternalSearchFolders } from './externalSearchFolders.js';
import { initializeDatabase } from './migrate.js';

const FOLDER_ID = 'folder-changes';

let tempRoot = '';
let libraryRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-folder-changes-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  libraryRoot = path.join(tempRoot, 'library');
  initializeDatabase();
  await writeDocument('alpha.md', 'alpha body');
  await writeDocument('beta.md', 'beta body');
  await writeDocument('nested/gamma.md', 'gamma body');
  await writeDocument('nested/deeper/delta.md', 'delta body');
  // Sorts right next to the directory above and must not be mistaken for something inside it.
  await writeDocument('nested.md', 'sibling body');
  await writeDocument('nested0.md', 'second sibling body');
  saveExternalSearchFolders([{
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: null,
    excluded_dirs: ['private'],
    folder_path: libraryRoot,
    id: FOLDER_ID
  }]);
  await refreshExternalSearchIndexes(FOLDER_ID);
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function writeDocument(relativePath: string, content: string) {
  const filePath = path.join(libraryRoot, relativePath);
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
}

const written = (relativePath: string): ExternalFolderChange => ({ relativePath, renamed: false });
const renamed = (relativePath: string): ExternalFolderChange => ({ relativePath, renamed: true });
const apply = (...changes: ExternalFolderChange[]) => refreshExternalSearchIndexes(FOLDER_ID, { changes });
const folderState = () => loadExternalSearchFolders().find((folder) => folder.id === FOLDER_ID)!;

function present() {
  return new Map(openDatabaseConnection().driver.queryAll<{ content: string; relative_path: string }>(
    `SELECT relative_path, content FROM external_documents WHERE folder_id = ? AND is_present = 1
     ORDER BY relative_path`, [FOLDER_ID]
  ).map((row) => [row.relative_path, row.content]));
}

const snapshot = () => ({
  documents: openDatabaseConnection().driver.queryAll('SELECT * FROM external_documents ORDER BY document_id'),
  folder: folderState()
});

it('stores added, edited and deleted files from their reported paths alone', async () => {
  await writeDocument('alpha.md', 'alpha body, edited');
  await writeDocument('new/epsilon.md', 'epsilon body');
  await fs.rm(path.join(libraryRoot, 'beta.md'));
  // Not reported, so it is left for the next scan of the whole folder.
  await writeDocument('nested0.md', 'unreported edit');

  await apply(written('alpha.md'), renamed('new'), renamed('beta.md'));

  expect(present().get('alpha.md')).toBe('alpha body, edited');
  expect(present().get('new/epsilon.md')).toBe('epsilon body');
  expect(present().has('beta.md')).toBe(false);
  expect(present().get('nested0.md')).toBe('second sibling body');
  expect(folderState()).toMatchObject({ document_count: present().size, status: 'ready' });
});

it('moves everything under a renamed directory and leaves similarly named neighbours', async () => {
  await fs.rename(path.join(libraryRoot, 'nested'), path.join(libraryRoot, 'moved'));

  await apply(renamed('nested'), renamed('moved'));

  expect([...present().keys()]).toEqual([
    'alpha.md', 'beta.md', 'moved/deeper/delta.md', 'moved/gamma.md', 'nested.md', 'nested0.md'
  ]);
});

it('removes the documents of a directory that was moved out of the folder', async () => {
  await fs.rename(path.join(libraryRoot, 'nested'), path.join(tempRoot, 'outside'));

  await apply(renamed('nested'));

  expect([...present().keys()]).toEqual(['alpha.md', 'beta.md', 'nested.md', 'nested0.md']);
  expect(folderState().document_count).toBe(4);
});

it('keeps only the new spelling after a rename that changes letter case', async () => {
  await fs.rename(path.join(libraryRoot, 'alpha.md'), path.join(libraryRoot, 'Alpha.md'));

  await apply(renamed('alpha.md'), renamed('Alpha.md'));

  expect(present().has('alpha.md')).toBe(false);
  expect(present().get('Alpha.md')).toBe('alpha body');
});

it('writes nothing when the reported paths already match', async () => {
  const before = snapshot();
  await writeDocument('private/secret.md', 'excluded body');
  await writeDocument('picture.png', 'not a document');

  await apply(written('alpha.md'), written('nested'), renamed('private'), renamed('picture.png'),
    renamed('gone-before-it-was-seen.md'), renamed('private/secret.md'));

  expect(snapshot()).toEqual(before);
});

it('deletes nothing when the whole folder is gone', async () => {
  const before = [...present()];
  await fs.rename(libraryRoot, path.join(tempRoot, 'unplugged'));

  await apply(renamed('alpha.md'), renamed('nested'));

  expect([...present()]).toEqual(before);
  expect(folderState().status).toBe('error');
});

it('scans a folder in error as a whole, whatever was reported', async () => {
  const away = path.join(tempRoot, 'unplugged');
  await fs.rename(libraryRoot, away);
  await refreshExternalSearchIndexes(FOLDER_ID);
  await fs.rename(away, libraryRoot);
  await writeDocument('beta.md', 'edited while away');

  await apply(written('alpha.md'));

  expect(present().get('beta.md')).toBe('edited while away');
  expect(folderState()).toMatchObject({ last_error: null, status: 'ready' });
});
