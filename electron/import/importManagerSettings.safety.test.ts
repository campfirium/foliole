// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-import-manager-safety-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { closeDatabaseConnection } from '../database/connection.js';
import { loadCurrentHostDesktopSources } from '../database/desktopSources.js';
import { initializeDatabase } from '../database/migrate.js';
import { seedReadwiseFolderSource } from '../database/readwiseFolderSourceTestSupport.js';
import { loadJsonSetting, saveJsonSetting } from '../database/settingsStore.js';

import { saveImportManagerSettings } from './importManagerSettings.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-import-manager-safety-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('keeps the retired Readwise folder source exactly as it was when settings are saved', () => {
  seedReadwiseFolderSource({
    highlightPath: '/old/Articles', id: 'articles-local', kind: 'articles', primaryPath: '/old/Full Document Contents/Articles'
  });
  saveJsonSetting('readwise_import_settings', { readwiseRootPath: '/old', version: 6 });
  const before = loadCurrentHostDesktopSources('readwise');

  const saved = saveImportManagerSettings({ readwiseRootPath: '/new', readwiseSources: [], titleStrategy: 'heading' });

  expect(loadCurrentHostDesktopSources('readwise')).toEqual(before);
  expect(saved).toMatchObject({ readwiseRootPath: '/old', titleStrategy: 'heading' });
  expect(saved.readwiseSources[0]).toMatchObject({
    id: 'articles-local', keepState: 'enabled', primaryPath: '/old/Full Document Contents/Articles'
  });
  expect(loadJsonSetting('readwise_import_settings')).toMatchObject({ readwiseRootPath: '/old' });
});
