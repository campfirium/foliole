// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { saveJsonSetting } from '../database/settingsStore.js';

import { loadImportManagerSettings, saveImportManagerSettings } from './importManagerSettings.js';
import { runReadwiseReaderImport } from './readwiseReaderImportRun.js';
import { previewReadwiseReaderImport } from './readwiseSyncPreview.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-readwise-off-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it.each(['relay', 'off'])('imports nothing from a configured export folder when the stored mode is %s', async (mode) => {
  const folder = path.join(tempRoot, 'Readwise');
  await fs.mkdir(folder, { recursive: true });
  await fs.writeFile(path.join(folder, 'Article.md'), '# Article\n\nBody.');
  const settings = loadImportManagerSettings();
  saveImportManagerSettings({
    ...settings,
    readwiseReaderConfig: { ...settings.readwiseReaderConfig, enabled: true },
    readwiseRootPath: folder,
    readwiseSources: settings.readwiseSources.map((source) => ({
      ...source, highlightPath: folder, keepState: 'enabled', primaryPath: folder
    }))
  });
  saveJsonSetting('readwise_source_mode', { mode, version: 1 });

  await expect(previewReadwiseReaderImport()).resolves.toMatchObject({ entries: [], total_count: 0 });
  await expect(runReadwiseReaderImport()).resolves.toMatchObject({
    imported_count: 0, source_count: 0, status: 'completed'
  });
  expect(openDatabaseConnection().driver.queryAll(
    "SELECT id FROM nodes WHERE title = 'Article'"
  )).toEqual([]);
});
