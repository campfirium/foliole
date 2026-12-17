// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ appDataDir: '/tmp/foliole-skipped-image-tests', showOpenDialog: vi.fn() }));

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

import { runTextFileImport } from './importTextFile.js';
import { createTestZip } from './testZipBuilder.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-skipped-image-test-'));
  mocks.appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

async function write(name: string, content: string | Buffer) {
  const filePath = path.join(tempRoot, name);
  await fs.writeFile(filePath, content);
  return filePath;
}

async function importChosen(filePaths: string[]) {
  mocks.showOpenDialog.mockResolvedValue({ canceled: false, filePaths });
  return (await runTextFileImport())!;
}

it('names each skipped image once per document and suggests a package only for unreadable ones', async () => {
  await write('drawing.tiff', 'tiff');
  const lost = await write('lost.md', '![a](images/%E5%9B%BE.png)\n\n![again](images/%E5%9B%BE.png)\n\n![s](drawing.tiff)');
  const unsupported = await write('vector.md', '![s](drawing.tiff)');
  const fine = await write('fine.md', 'No images');

  const result = await importChosen([lost, unsupported, fine]);

  expect(result.skipped_images).toEqual([
    { source_name: 'lost.md', suggest_package: true, images: [
      { path: 'images/图.png', reason: 'missing' }, { path: 'drawing.tiff', reason: 'unsupported' }
    ] },
    { source_name: 'vector.md', suggest_package: false, images: [{ path: 'drawing.tiff', reason: 'unsupported' }] }
  ]);
});

it('lists what every note of a package lacks without suggesting another package', async () => {
  const zip = await write('book.zip', createTestZip([
    { name: 'one.md', content: '![a](a.png)' }, { name: 'two.md', content: '![b](b.png)' }
  ]));

  const result = await importChosen([zip]);

  expect(result.skipped_images).toEqual([
    { source_name: 'one.md', suggest_package: false, images: [{ path: 'a.png', reason: 'missing' }] },
    { source_name: 'two.md', suggest_package: false, images: [{ path: 'b.png', reason: 'missing' }] }
  ]);
});
