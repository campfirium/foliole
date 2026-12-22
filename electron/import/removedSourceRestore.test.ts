// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-removed-import-restore-tests';
const { notifyManagedInboxUpdated } = vi.hoisted(() => ({
  notifyManagedInboxUpdated: vi.fn()
}));
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=',
  'base64'
);

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_data_dir: mockedAppDataDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

vi.mock('./managedInboxEvents.js', () => ({
  notifyManagedInboxUpdated
}));

import { closeDatabaseConnection, openDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';
import { deleteNodesPermanently } from '../database/nodeMutations.js';
import { loadRemovedSourcesWithBodies as loadRemovedSources } from '../ipc/removedSourcesPayload.test-support.js';

import { saveImportManagerSettings } from './importManagerSettings.js';
import { runKeepImportRule } from './keepImportService.js';
import { restoreRemovedSource } from './removedSourceRestore.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-removed-import-restore-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
  notifyManagedInboxUpdated.mockReset();
});

function saveGenericKeepSettings(sourceDir: string) {
  saveImportManagerSettings({
    sources: [
      {
        actionMode: 'keep',
        archivePath: '',
        highlightMode: 'merged',
        highlightPath: '',
        id: 'draft-import-source-301',
        keepPreview: null,
        keepState: 'enabled',
        primaryPath: sourceDir
      }
    ]
  });
}

async function expectRemovedSourceUsesCachedContent(sourceDir: string) {
  const loadedEntries = (await loadRemovedSources()).entries;
  expect(loadedEntries).toEqual([
    expect.objectContaining({
      content: expect.stringContaining('![Cover](foliole-ext-image://resource/?'),
      content_preview: 'Fresh body',
      source_path: 'entry.md',
      title: 'Entry'
    })
  ]);
  await fs.rm(path.join(sourceDir, 'entry.md'));
  expect((await loadRemovedSources()).entries).toEqual([
    expect.objectContaining({
      content: expect.stringContaining('![Cover](foliole-ext-image://resource/?'),
      source_path: 'entry.md',
      title: 'Entry'
    })
  ]);
  const cached = openDatabaseConnection().sqlite
    .prepare(`SELECT title, content FROM keep_import_item_cache WHERE rule_id = ? AND source_path = ?`)
    .get('draft-import-source-301', 'entry.md');
  expect(cached).toMatchObject({
    content: expect.stringContaining('![Cover](foliole-ext-image://resource/?'),
    title: 'Entry'
  });
  expect((cached as { content?: string } | null)?.content).toContain('Fresh body');
  await fs.writeFile(path.join(sourceDir, 'entry.md'), '# Entry\n\n![Cover](images/cover.png)\n\nFresh body\n', 'utf8');
}

it('restores a removed import by importing a fresh initial topic', async () => {
  const sourceDir = path.join(tempRoot, 'watch');
  const imageDir = path.join(sourceDir, 'images');
  await fs.mkdir(sourceDir, { recursive: true });
  await fs.mkdir(imageDir, { recursive: true });
  await fs.writeFile(path.join(imageDir, 'cover.png'), PNG_BYTES);
  await fs.writeFile(path.join(sourceDir, 'entry.md'), '# Entry\n\n![Cover](images/cover.png)\n\nFresh body\n', 'utf8');
  saveGenericKeepSettings(sourceDir);
  await runKeepImportRule({
    directoryPath: sourceDir,
    highlightPolicy: 'reference_only',
    ruleId: 'draft-import-source-301'
  });
  const firstRow = openDatabaseConnection().sqlite
    .prepare(`SELECT last_node_id FROM keep_import_items WHERE rule_id = ? AND source_path = ?`)
    .get('draft-import-source-301', 'entry.md') as { last_node_id: string };
  deleteNodesPermanently({
    nodeIds: [firstRow.last_node_id]
  });

  await expectRemovedSourceUsesCachedContent(sourceDir);

  const result = await restoreRemovedSource('draft-import-source-301', 'entry.md');

  expect(result).toMatchObject({ status: 'restored' });
  expect(result.node_id).toEqual(expect.any(String));
  expect(result.node_id).not.toBe(firstRow.last_node_id);
  expect(
    openDatabaseConnection().sqlite
      .prepare(`SELECT local_node_state, last_status, last_node_id FROM keep_import_items WHERE source_path = ?`)
      .get('entry.md')
  ).toMatchObject({
    last_node_id: result.node_id,
    last_status: 'imported',
    local_node_state: 'active'
  });
});
