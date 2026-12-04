// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appDataDir = '';
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: appDataDir, app_cache_dir: path.join(appDataDir, 'cache'),
    app_config_dir: path.join(appDataDir, 'config'), app_log_dir: path.join(appDataDir, 'logs')
  })
}));
vi.mock('./managedInboxEvents.js', () => ({ notifyManagedInboxUpdated: vi.fn() }));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { markMissingKeepImportItems } from '../database/keepImportItems.js';
import { initializeDatabase } from '../database/migrate.js';
import { discoverDirectoryImportSources } from '../ipc/importSourcePipeline.js';

import { reconcileKeepImportCatalog } from './keepImportCatalogReconcile.js';
import { saveReadwiseKeepImportSettings, seedReadwiseArticleFixture } from './keepImportReadwiseTestSupport.js';
import { runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig } from './keepImportService.test-support.js';

const RULE_ID = 'draft-import-source-scale';
let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-keep-scale-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function seedWatchedFolder(count: number) {
  const sourceDir = path.join(tempRoot, 'sources');
  await fs.mkdir(sourceDir, { recursive: true });
  const names = Array.from({ length: count }, (_, index) => `entry-${index}.md`);
  for (const name of names) await fs.writeFile(path.join(sourceDir, name), `# ${name}\nBody\n`, 'utf8');
  return { config: createGenericKeepImportConfig(sourceDir, RULE_ID), names, sourceDir };
}

function readRows() {
  return openDatabaseConnection().sqlite
    .prepare('SELECT source_path, source_state, last_seen_at FROM keep_import_items WHERE rule_id = ? ORDER BY source_path')
    .all(RULE_ID) as Array<{ last_seen_at: string; source_path: string; source_state: string }>;
}

it('refreshes unchanged catalog rows with one write per run', async () => {
  const { config } = await seedWatchedFolder(6);
  await runKeepImportRule(config);
  const driver = openDatabaseConnection().driver;
  openDatabaseConnection().sqlite.prepare(`UPDATE keep_import_items SET last_seen_at = '2000-01-01T00:00:00.000Z'`).run();
  const execute = vi.spyOn(driver, 'execute');

  await runKeepImportRule(config);

  const catalogWrites = execute.mock.calls.filter(([sql]) => /(INSERT INTO|UPDATE) keep_import_items/.test(sql));
  // one batched last_seen_at refresh plus the missing-file sweep
  expect(catalogWrites).toHaveLength(2);
  expect(readRows().every((row) => row.last_seen_at > '2000-01-01T00:00:00.000Z')).toBe(true);
});

it('marks missing files in a folder with more files than SQLite can bind', async () => {
  const { config, names, sourceDir } = await seedWatchedFolder(3);
  await runKeepImportRule(config);
  await fs.rm(path.join(sourceDir, names[2]!));
  const present = [names[0]!, names[1]!, ...Array.from({ length: 33_000 }, (_, index) => `extra-${index}.md`)];

  markMissingKeepImportItems(RULE_ID, present);

  expect(readRows().map((row) => row.source_state)).toEqual(['present', 'present', 'missing']);
});

it('leaves Readwise files unread when the catalog snapshot is still current', async () => {
  const paths = await seedReadwiseArticleFixture(tempRoot);
  saveReadwiseKeepImportSettings(paths);
  const config = {
    directoryPath: paths.fullDocumentDir, highlightPolicy: 'reference_only' as const,
    ruleId: 'draft-import-source-1', sourceType: 'readwise' as const
  };
  await runKeepImportRule(config);
  const sources = await discoverDirectoryImportSources(paths.fullDocumentDir);
  const readFile = vi.spyOn(fs, 'readFile');

  await reconcileKeepImportCatalog(config, sources);

  expect(readFile.mock.calls.map(([target]) => String(target)).filter((target) => target.startsWith(tempRoot)))
    .toEqual([]);
});
