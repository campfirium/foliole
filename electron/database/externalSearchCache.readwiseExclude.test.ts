// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-search-readwise-exclude';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { saveImportManagerSettings } from '../import/importManagerSettings.js';

import { closeDatabaseConnection } from './connection.js';
import { resolveAutoExcludedPaths } from './externalFolderRefreshSupport.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { initializeDatabase } from './migrate.js';
import { seedReadwiseFolderSource } from './readwiseFolderSourceTestSupport.js';
import { saveJsonSetting } from './settingsStore.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-readwise-exclude-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function saveExternalFolder(folderPath: string) {
  saveExternalSearchFolders([
    {
      attachment_mode: 'document_relative_first_then_fixed_root',
      attachment_root_path: null,
      excluded_dirs: [],
      folder_path: folderPath,
      id: 'folder-1'
    }
  ]);
}

function leaveOldReadwiseFolder(readwiseRoot: string) {
  saveJsonSetting('readwise_import_settings', { readwiseRootPath: readwiseRoot, version: 6 });
  seedReadwiseFolderSource({
    highlightPath: path.join(readwiseRoot, 'Articles'), id: 'articles-local', kind: 'articles',
    primaryPath: path.join(readwiseRoot, 'Full Document Contents', 'Articles')
  });
}

it('lets a folder above the retired Readwise export folder become an External source', () => {
  const vaultRoot = path.join(tempRoot, 'vault');
  leaveOldReadwiseFolder(path.join(vaultRoot, 'Readwise'));

  expect(() => saveExternalFolder(vaultRoot)).not.toThrow();
  expect(resolveAutoExcludedPaths()).not.toContain(path.join(vaultRoot, 'Readwise'));
});

it('lets the retired Readwise export folder itself be watched', () => {
  const readwiseRoot = path.join(tempRoot, 'Readwise');
  leaveOldReadwiseFolder(readwiseRoot);
  const articles = path.join(readwiseRoot, 'Full Document Contents', 'Articles');

  const saved = saveImportManagerSettings({ sources: [{
    actionMode: 'keep', archivePath: '', highlightMode: 'merged', highlightPath: '', id: 'draft-import-source-101',
    keepPreview: null, keepState: 'enabled', primaryPath: articles
  }] });
  expect(saved.sources[0]?.primaryPath).toBe(articles);
});
