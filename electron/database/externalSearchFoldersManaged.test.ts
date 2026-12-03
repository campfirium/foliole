// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-folder-managed-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { saveImportManagerSettings } from '../import/importManagerSettings.js';

import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-folder-managed-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function input(id: string, folderPath: string) {
  return { attachment_mode: 'document_relative_first_then_fixed_root' as const, attachment_root_path: null,
    excluded_dirs: [], folder_path: folderPath, id };
}

it('never stores or syncs the Opened and Readwise groups submitted with real folders', () => {
  const readwiseRoot = path.join(tempRoot, 'readwise');
  saveImportManagerSettings({ readwiseRootPath: readwiseRoot });

  const saved = saveExternalSearchFolders([
    input('docs', path.join(tempRoot, 'docs')),
    input('opened-external-documents', 'Local'),
    input('readwise-reader-import-articles', path.join(readwiseRoot, 'Articles'))
  ]);

  expect(saved.map((folder) => folder.id)).toEqual(['docs']);
  const driver = openDatabaseConnection().driver;
  expect(driver.queryAll('SELECT id FROM external_search_folders')).toEqual([{ id: 'docs' }]);
  expect(driver.queryAll("SELECT config_ref FROM desktop_sources WHERE source_type = 'external'"))
    .toEqual([{ config_ref: 'docs' }]);
  expect(driver.queryAll("SELECT object_id FROM sync_object_state WHERE object_type = 'external_folder'"))
    .toEqual([{ object_id: 'docs' }]);
});
