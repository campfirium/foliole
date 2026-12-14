// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let mockedAppDataDir = '/tmp/foliole-backup-damaged-record';

vi.mock('./backupFileDisposition.js', () => ({
  moveManagedBackupToTrash: (filePath: string) => fs.rm(filePath)
}));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

import { pruneManagedDatabaseBackups } from './backupCatalog.js';
import { BACKUP_MANAGEMENT_FILE } from './backupManagement.js';
import { createApplicationDatabaseBackup, restoreApplicationDatabaseBackup } from './backupRestore.js';
import { DEFAULT_BACKUP_SETTINGS } from './backupSettingsDefaults.js';
import { closeDatabaseConnection } from './connection.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-damaged-record-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it.each([
  ['zero-filled', Buffer.alloc(256)],
  ['empty', Buffer.alloc(0)],
  ['truncated', Buffer.from('{"version":1,"white')]
])('restores and keeps existing backups when the backup record is %s', async (_label, damaged) => {
  const backup = await createApplicationDatabaseBackup();
  const directory = path.dirname(backup.destinationPath);
  const recordPath = path.join(directory, BACKUP_MANAGEMENT_FILE);
  await fs.writeFile(recordPath, damaged);

  await restoreApplicationDatabaseBackup({ sourcePath: backup.destinationPath });
  const later = Date.now() + 2 * 24 * 60 * 60 * 1000;
  await pruneManagedDatabaseBackups(directory, DEFAULT_BACKUP_SETTINGS, {
    disposeFile: (filePath) => fs.rm(filePath), now: later
  });

  await expect(fs.stat(backup.destinationPath)).resolves.toBeDefined();
  expect(JSON.parse(await fs.readFile(recordPath, 'utf8'))).toMatchObject({
    version: 1, unidentified: expect.arrayContaining([path.basename(backup.destinationPath)])
  });
});
