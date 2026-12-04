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

import { closeDatabaseConnection } from '../database/connection.js';
import { initializeDatabase } from '../database/migrate.js';

import { runKeepImportRule } from './keepImportService.js';
import { createGenericKeepImportConfig } from './keepImportService.test-support.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-keep-reread-'));
  appDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('reads only the changed file when one file in a watched folder changes', async () => {
  const sourceDir = path.join(tempRoot, 'sources');
  await fs.mkdir(sourceDir, { recursive: true });
  const names = Array.from({ length: 6 }, (_, index) => `entry-${index}.md`);
  for (const name of names) await fs.writeFile(path.join(sourceDir, name), `# ${name}\nBody\n`, 'utf8');
  const config = createGenericKeepImportConfig(sourceDir, 'draft-import-source-reread');
  await runKeepImportRule(config);

  await fs.writeFile(path.join(sourceDir, 'entry-0.md'), '# entry-0.md\nA longer changed body\n', 'utf8');
  const readFile = vi.spyOn(fs, 'readFile');
  await runKeepImportRule(config);

  const readNames = new Set(readFile.mock.calls
    .map(([target]) => String(target))
    .filter((target) => target.startsWith(sourceDir))
    .map((target) => path.basename(target)));
  expect([...readNames].sort()).toEqual(['entry-0.md']);
});
