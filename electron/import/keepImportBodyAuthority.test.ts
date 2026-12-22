// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-keep-import-readwise-body-authority-tests';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

vi.mock('./managedInboxEvents.js', () => ({ notifyManagedInboxUpdated: vi.fn() }));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { saveImportManagerSettings } from './importManagerSettings.js';
import { runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig } from './keepImportService.test-support.js';
import { loadNodeSourceUpdatePreview } from './nodeSourceUpdatePreview.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-keep-readwise-body-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { force: true, recursive: true });
});

it('keeps the complete body and previews the source change without a cached blob', async () => {
  const sourceDir = path.join(tempRoot, 'sources');
  const filePath = path.join(sourceDir, 'entry.md');
  await fs.mkdir(sourceDir, { recursive: true });
  await fs.writeFile(filePath, '# Entry\n\nOriginal body.', 'utf8');
  const config = createGenericKeepImportConfig(sourceDir, 'draft-import-source-101');
  saveImportManagerSettings({
    sources: [{
      actionMode: 'keep', archivePath: '', highlightMode: 'merged', highlightPath: '',
      id: 'draft-import-source-101', keepPreview: null, keepState: 'enabled', primaryPath: sourceDir
    }]
  });
  await runKeepImportRule(config);
  const driver = openDatabaseConnection().driver;
  const readNode = () => driver.queryOne<{ body_blob_hash: string; content: string; id: string }>(
    `SELECT nodes.id, nodes.content, nodes.body_blob_hash FROM nodes
     JOIN import_sources ON import_sources.latest_node_id = nodes.id WHERE import_sources.source_name = 'entry.md'`
  )!;
  const before = readNode();
  driver.execute('DELETE FROM content_blob_data WHERE hash = ?', [before.body_blob_hash]);

  await fs.writeFile(filePath, '# Entry\n\nUpstream replacement body.', 'utf8');
  await runKeepImportRule(config);

  expect(readNode()).toEqual(before);
  await expect(loadNodeSourceUpdatePreview(before.id)).resolves.toMatchObject({
    current_content: expect.stringContaining('Original body.'),
    updated_content: expect.stringContaining('Upstream replacement body.')
  });
});
