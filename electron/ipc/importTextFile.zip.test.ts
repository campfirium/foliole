// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ appDataDir: '/tmp/foliole-zip-command-tests', showOpenDialog: vi.fn() }));

vi.mock('electron', () => ({
  BrowserWindow: { getAllWindows: () => [] },
  dialog: { showOpenDialog: mocks.showOpenDialog }
}));

vi.mock('./paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mocks.appDataDir,
    app_cache_dir: path.join(mocks.appDataDir, 'cache'),
    app_config_dir: path.join(mocks.appDataDir, 'config'),
    app_log_dir: path.join(mocks.appDataDir, 'logs')
  })
}));

import { closeDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { runTextFileImport, selectImportTextFile } from './importTextFile.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-zip-command-test-'));
  mocks.appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function chooseZip(entries: Parameters<typeof createTestZip>[0]) {
  const zipPath = path.join(tempRoot, 'book.zip');
  await fs.writeFile(zipPath, createTestZip(entries));
  mocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [zipPath] });
  const selected = await selectImportTextFile();
  expect(selected).toEqual([expect.objectContaining({ file_name: 'book.zip' })]);
  return selected![0]!.file_path;
}

it('returns a tree patch covering every topic of a chosen package', async () => {
  const filePath = await chooseZip([{ name: 'one.md', content: 'First' }, { name: 'two.md', content: 'Second' }]);

  const result = await runTextFileImport(undefined, { file_path: filePath });

  expect(result).toMatchObject({ result_status: 'imported', source_name: 'two.md' });
  const patch = result!.node_mutation_patch!;
  expect(patch.createdNodeIds).toHaveLength(2);
  expect(patch.nodes.map(node => node.title)).toEqual(expect.arrayContaining(['one', 'two']));
});

it('reports a package without Markdown as one failed import', async () => {
  const filePath = await chooseZip([{ name: 'cover.png', content: 'x' }]);

  const result = await runTextFileImport(undefined, { file_path: filePath });

  expect(result).toMatchObject({
    result_status: 'failed',
    failure_reason: 'ZIP import failed: the package has no Markdown or HTML file',
    source_name: 'book.zip'
  });
});
