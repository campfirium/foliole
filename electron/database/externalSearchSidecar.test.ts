// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY } from '../../lib/core/database/fullTextSearchIndexStrategy.js';

let mockedAppDataDir = '/tmp/foliole-external-search-sidecar';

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
import { closeExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { searchExternalDocuments } from './externalSearchIndex.testSupport.js';
import { initializeDatabase } from './migrate.js';
import { saveJsonSetting } from './settingsStore.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-sidecar-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeExternalSearchCacheDatabase();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

function readExternalSearchIndexSql() {
  return openDatabaseConnection().driver
    .queryOne<{ sql: string }>("SELECT sql FROM search.sqlite_master WHERE type = 'table' AND name = 'external_search'")?.sql;
}

function readExternalSearchEntryCount() {
  return openDatabaseConnection().driver
    .queryOne<{ count: number }>("SELECT COUNT(*) AS count FROM search.external_search_map WHERE kind = 'external'")?.count;
}

async function writeTextFile(filePath: string, content: string, modifiedAt: string) {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, content, 'utf8');
  const modifiedDate = new Date(modifiedAt);
  await fs.utimes(filePath, modifiedDate, modifiedDate);
}

it('refills the external index with the selected tokenizer from stored documents', async () => {
  const libraryRoot = path.join(tempRoot, 'library-strategy');
  const presentPath = path.join(libraryRoot, 'present.md');
  const missingPath = path.join(libraryRoot, 'missing.md');
  await writeTextFile(presentPath, 'alpha searchable body', '2026-04-21T01:00:00.000Z');
  await writeTextFile(missingPath, 'missing should not search', '2026-04-21T01:01:00.000Z');
  saveExternalSearchFolders([
    {
      attachment_mode: 'document_relative_first_then_fixed_root',
      attachment_root_path: null,
      excluded_dirs: [],
      folder_path: libraryRoot,
      id: 'folder-strategy'
    }
  ]);

  await refreshExternalSearchIndexes();
  await fs.unlink(missingPath);
  await refreshExternalSearchIndexes();
  await fs.rm(libraryRoot, { recursive: true, force: true });

  saveJsonSetting('app_settings', { [FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY]: 'word-based' });
  expect(searchExternalDocuments('alpha').map((item) => item.id)).toContain(presentPath);

  expect(readExternalSearchIndexSql()).toContain("tokenize = 'unicode61'");
  expect(readExternalSearchEntryCount()).toBe(1);
  expect(searchExternalDocuments('missing')).toHaveLength(0);

  saveJsonSetting('app_settings', { [FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY]: 'cjk-trigram' });
  expect(searchExternalDocuments('alpha').map((item) => item.id)).toContain(presentPath);

  expect(readExternalSearchIndexSql()).toContain("tokenize = 'trigram'");
  expect(readExternalSearchEntryCount()).toBe(1);
});
