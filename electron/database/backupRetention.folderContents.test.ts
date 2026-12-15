// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { listManagedDatabaseBackups, pruneManagedDatabaseBackups } from './backupCatalog.js';
import { DEFAULT_BACKUP_SETTINGS } from './backupSettingsDefaults.js';
import { copyExtraBackup } from './extraBackupCopies.js';

vi.mock('electron', () => ({ app: { getPreferredSystemLanguages: () => ['en'] } }));

let directory = '';
const newest = 'foliole-auto-261002-100000.db';
const older = 'foliole-auto-250101-100000.db';

beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-backup-folder-'));
});
afterEach(async () => {
  vi.restoreAllMocks(); await fs.rm(directory, { recursive: true, force: true }); });

it('applies the retention rules to every backup in the folder and leaves other files alone', async () => {
  await write(directory, newest, '2026-10-02');
  await write(directory, older, '2025-01-01');
  await write(directory, 'personal.db', '2025-01-01');
  await write(directory, '.foliole-backup-management.json', '2025-01-01', Buffer.alloc(64));
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);

  const result = await pruneManagedDatabaseBackups(directory, { ...DEFAULT_BACKUP_SETTINGS,
    hourly_max_count: 1, daily_max_count: 0, weekly_max_count: 0, monthly_max_count: 0 },
  { disposeFile: (filePath) => fs.rm(filePath) });

  expect(result).toMatchObject({ deletedCount: 1, failedCount: 0 });
  expect((await listManagedDatabaseBackups(directory)).map((entry) => entry.fileName)).toEqual([newest]);
  await expect(fs.stat(path.join(directory, 'personal.db'))).resolves.toBeDefined();
});

it('leaves a backup copied in from elsewhere alone for a day', async () => {
  await write(directory, newest, '2026-10-02');
  await write(directory, older, '2025-01-01');
  const prune = () => pruneManagedDatabaseBackups(directory, { ...DEFAULT_BACKUP_SETTINGS,
    hourly_max_count: 1, daily_max_count: 0, weekly_max_count: 0, monthly_max_count: 0,
    total_size_limit_bytes: 1 }, { disposeFile: (filePath) => fs.rm(filePath) });

  await expect(prune()).resolves.toMatchObject({ deletedCount: 0 });
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 25 * 60 * 60 * 1000);
  await expect(prune()).resolves.toMatchObject({ deletedCount: 1 });
  expect((await listManagedDatabaseBackups(directory)).map((entry) => entry.fileName)).toEqual([newest]);
});

it('keeps only the configured number of backups in the extra location', async () => {
  const extra = path.join(directory, 'extra');
  await fs.mkdir(extra);
  await write(directory, newest, '2026-10-02');
  await write(extra, older, '2025-01-01');

  const result = await copyExtraBackup({ extraBackupDir: extra, primaryBackupDir: directory,
    sourcePath: path.join(directory, newest), maxCount: 1, disposeFile: (filePath) => fs.rm(filePath) });

  expect(result.status).toBe('copied');
  expect(await fs.readdir(extra)).toEqual([newest]);
});

async function write(folder: string, name: string, day: string, content = Buffer.alloc(10)) {
  const filePath = path.join(folder, name);
  await fs.writeFile(filePath, content);
  const time = new Date(`${day}T10:00:00Z`);
  await fs.utimes(filePath, time, time);
}
