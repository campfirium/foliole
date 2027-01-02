// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-trash-external-tests';
const trashItem = vi.hoisted(() => vi.fn<(filePath: string) => Promise<void>>());

vi.mock('electron', () => ({ shell: { trashItem } }));
vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection } from '../database/connection.js';
import { refreshExternalSearchIndexes } from '../database/externalSearchCache.js';
import { loadExternalSearchFolders, saveExternalSearchFolders } from '../database/externalSearchFolders.js';
import { searchExternalDocuments } from '../database/externalSearchIndex.testSupport.js';
import { listLocalFiles, readLocalFile } from '../database/localFiles.js';
import { initializeDatabase } from '../database/migrate.js';

import { trashExternalFolderFile } from './trashExternalFolderFile.js';

let tempRoot = '';
let filePath = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-trash-external-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
  const folderPath = path.join(tempRoot, 'folder');
  filePath = path.join(folderPath, 'unwanted.md');
  await fs.mkdir(folderPath);
  await fs.writeFile(filePath, 'unwantedmarker', 'utf8');
  await fs.writeFile(path.join(folderPath, 'kept.md'), 'keptmarker', 'utf8');
  saveExternalSearchFolders([{ attachment_mode: 'document_relative_first_then_fixed_root', attachment_root_path: null,
    excluded_dirs: [], folder_path: folderPath, id: 'folder' }]);
  await refreshExternalSearchIndexes('folder');
  trashItem.mockReset().mockImplementation((target) => fs.rm(target));
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('moves a connected folder file to the system trash and takes it out of search and the opened list', async () => {
  await readLocalFile(filePath);

  await expect(trashExternalFolderFile(filePath)).resolves.toEqual({ status: 'trashed' });

  expect(trashItem).toHaveBeenCalledExactlyOnceWith(filePath);
  expect(searchExternalDocuments('unwantedmarker')).toEqual([]);
  expect(searchExternalDocuments('keptmarker')).toHaveLength(1);
  expect(loadExternalSearchFolders()).toMatchObject([{ document_count: 1, id: 'folder', status: 'ready' }]);
  expect(listLocalFiles()).toEqual([]);
});

it('refuses a file outside the connected folders', async () => {
  const outside = path.join(tempRoot, 'outside.md');
  await fs.writeFile(outside, 'outside', 'utf8');
  await readLocalFile(outside);

  await expect(trashExternalFolderFile(outside)).resolves.toEqual({ status: 'refused' });
  await expect(trashExternalFolderFile(path.join(tempRoot, 'folder', '..', 'outside.md'))).resolves.toEqual({ status: 'refused' });

  expect(trashItem).not.toHaveBeenCalled();
});

it('keeps the document when the system cannot move the file', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  trashItem.mockRejectedValue(new Error('no trash on this volume'));

  await expect(trashExternalFolderFile(filePath)).resolves.toEqual({ status: 'failed' });

  expect(searchExternalDocuments('unwantedmarker')).toHaveLength(1);
});
