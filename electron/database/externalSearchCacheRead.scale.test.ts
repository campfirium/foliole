// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-external-search-read-scale';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

const sourceReads = vi.hoisted(() => ({ count: 0 }));

vi.mock('./desktopSources.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('./desktopSources.js')>();
  const counted = <A extends unknown[], R>(run: (...args: A) => R) => (...args: A) => {
    sourceReads.count += 1;
    return run(...args);
  };
  return {
    ...original,
    createDesktopSourceAddressResolver: counted(original.createDesktopSourceAddressResolver),
    loadDesktopSourceByConfig: counted(original.loadDesktopSourceByConfig),
    resolveDesktopSourceAddress: counted(original.resolveDesktopSourceAddress)
  };
});

import { closeDatabaseConnection } from './connection.js';
import { refreshExternalSearchIndexes } from './externalSearchCache.js';
import { closeExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { loadExternalSearchBrowseEntries, loadExternalSearchPreview } from './externalSearchCacheRead.js';
import { saveExternalSearchFolders } from './externalSearchFolders.js';
import { initializeDatabase } from './migrate.js';

const FOLDER_ID = 'folder-scale';
const DOCUMENT_COUNT = 60;

let tempRoot = '';
let libraryRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-external-read-scale-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  libraryRoot = path.join(tempRoot, 'library');
  initializeDatabase();
  await fs.mkdir(path.join(libraryRoot, 'nested'), { recursive: true });
  for (let index = 0; index < DOCUMENT_COUNT; index += 1) {
    await fs.writeFile(path.join(libraryRoot, 'nested', `doc-${index}.md`), `# Doc ${index}`, 'utf8');
  }
  saveExternalSearchFolders([{
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: null,
    excluded_dirs: [],
    folder_path: libraryRoot,
    id: FOLDER_ID
  }]);
  await refreshExternalSearchIndexes(FOLDER_ID);
  sourceReads.count = 0;
});

afterEach(async () => {
  closeExternalSearchCacheDatabase();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('opens one document without resolving the source of every indexed document', () => {
  const documentPath = path.join(libraryRoot, 'nested', `doc-${DOCUMENT_COUNT - 1}.md`);

  expect(loadExternalSearchPreview(documentPath)).toMatchObject({
    absolute_path: documentPath, relative_path: `nested/doc-${DOCUMENT_COUNT - 1}.md`
  });
  expect(sourceReads.count).toBeLessThan(10);
});

it('returns nothing for a path outside every indexed folder', () => {
  expect(loadExternalSearchPreview(path.join(tempRoot, 'elsewhere.md'))).toBeNull();
  expect(sourceReads.count).toBeLessThan(10);
});

it('lists a folder without resolving its source once per document', () => {
  expect(loadExternalSearchBrowseEntries(FOLDER_ID)).toHaveLength(DOCUMENT_COUNT);
  expect(sourceReads.count).toBeLessThan(10);
});
