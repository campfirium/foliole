// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { NativeBackupSettings } from '../../lib/platform/nativeUtilityContract.js';

import { listManagedDatabaseBackups, pruneManagedDatabaseBackups } from './backupCatalog.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { createManagedSafetySnapshotWithBackup } from './managedSafetySnapshots.js';
import { initializeDatabase } from './migrate.js';

let mockedAppDataDir = '/tmp/foliole-safety-retention-tests';

// Fixtures are written just now with old dates; here they stand for backups that have always been in the folder.
vi.mock('./backupArrival.js', () => ({ isRecentlyBroughtIn: () => false }));
vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));

let tempRoot = '';
let backupDirectory = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-safety-retention-'));
  backupDirectory = path.join(tempRoot, 'Backups');
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  await fs.mkdir(backupDirectory, { recursive: true });
  initializeDatabase();
});

afterEach(async () => {
  vi.restoreAllMocks();
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

it('keeps the latest completed safety snapshot even when the directory remains over its size limit', async () => {
  await writeFixture('manual-2026-08-12_08-00-00-000.db', 10, '2026-08-12T08:00:00.000Z');
  await writeFixture('pre-restore-2026-08-12_09-00-00-000.db.gz', 30, '2026-08-12T09:00:00.000Z');

  const result = await pruneManagedDatabaseBackups(backupDirectory, settings(5), {
    disposeFile: removeFixture
  });

  expect(result).toMatchObject({
    capacityDeletedCount: 0,
    deletedCount: 0,
    remainingBytesOverLimit: 35,
    safetySnapshotFloorPreserved: true
  });
  await expect(fs.access(path.join(backupDirectory, 'pre-restore-2026-08-12_09-00-00-000.db.gz')))
    .resolves.toBeUndefined();
});

it('does not let a full-size protected snapshot evict completed restore points', async () => {
  await writeFixture('manual-2026-08-12_08-00-00-000.db', 10, '2026-08-12T08:00:00.000Z');
  await writeFixture('pre-restore-2026-08-12_09-00-00-000.db.gz', 10, '2026-08-12T09:00:00.000Z');
  let continueLink: (() => void) | undefined;
  let reportLinkStarted: (() => void) | undefined;
  const linkStarted = new Promise<void>((resolve) => { reportLinkStarted = resolve; });
  const linkGate = new Promise<void>((resolve) => { continueLink = resolve; });
  const originalLink = fs.link.bind(fs);
  vi.spyOn(fs, 'link').mockImplementation(async (existingPath, newPath) => {
    reportLinkStarted?.();
    await linkGate;
    await originalLink(existingPath, newPath);
  });
  const connection = openDatabaseConnection();
  const pendingSnapshot = createManagedSafetySnapshotWithBackup({
    destinationDirectory: backupDirectory,
    now: new Date('2026-08-12T10:00:00.000Z'),
    reason: 'pre-migration',
    sourceDatabase: connection.sqlite,
    sourcePath: connection.dbPath
  });
  await linkStarted;

  const result = await pruneManagedDatabaseBackups(backupDirectory, settings(20), {
    disposeFile: removeFixture
  });

  expect(result.deletedCount).toBe(0);
  const remainingFileNames = (await listManagedDatabaseBackups(backupDirectory)).map((entry) => entry.fileName);
  expect(remainingFileNames).toEqual(expect.arrayContaining([
      'manual-2026-08-12_08-00-00-000.db',
      'pre-restore-2026-08-12_09-00-00-000.db.gz'
    ]));
  expect(remainingFileNames.some((fileName) => fileName.startsWith('foliole-rollback-'))).toBe(true);
  continueLink?.();
  const snapshot = await pendingSnapshot;
  snapshot.release();
});

it.each(['EBUSY', 'EPERM'])('keeps an occupied restore point and reports only successful %s removals', async (code) => {
  const occupiedName = 'manual-2026-08-12_08-00-00-000.db';
  const removedName = 'manual-2026-08-12_09-00-00-000.db';
  const latestName = 'manual-2026-08-12_10-00-00-000.db';
  await writeFixture(occupiedName, 10, '2026-08-12T08:00:00.000Z');
  await writeFixture(removedName, 10, '2026-08-12T09:00:00.000Z');
  await writeFixture(latestName, 10, '2026-08-12T10:00:00.000Z');
  const occupiedPath = path.join(backupDirectory, occupiedName);
  const originalRm = fs.rm.bind(fs);
  vi.spyOn(fs, 'rm').mockImplementation(async (filePath, options) => {
    if (path.resolve(String(filePath)) === path.resolve(occupiedPath)) {
      throw Object.assign(new Error(code), { code });
    }
    await originalRm(filePath, options);
  });

  const result = await pruneManagedDatabaseBackups(backupDirectory, settings(100), {
    disposeFile: removeFixture
  });

  expect(result).toMatchObject({
    deletedCount: 1,
    failedCount: 1,
    policyDeletedCount: 1,
    releasedBytes: 10
  });
  await expect(fs.access(occupiedPath)).resolves.toBeUndefined();
  await expect(fs.access(path.join(backupDirectory, removedName))).rejects.toMatchObject({ code: 'ENOENT' });
  await expect(listManagedDatabaseBackups(backupDirectory)).resolves.toHaveLength(2);
});

it('uses the saved tier priority when the capacity cannot fit every selected point', async () => {
  await writeFixture('manual-2026-08-12_08-00-00-000.db', 10, '2026-08-12T08:00:00.000Z');
  await writeFixture('manual-2026-08-13_09-00-00-000.db', 10, '2026-08-13T09:00:00.000Z');
  await writeFixture('manual-2026-08-13_10-00-00-000.db', 10, '2026-08-13T10:00:00.000Z');
  const configured = {
    ...settings(20),
    daily_max_count: 2,
    hourly_max_count: 2,
    retention_priority: ['daily', 'hourly', 'weekly', 'monthly'] as NativeBackupSettings['retention_priority']
  };

  await pruneManagedDatabaseBackups(backupDirectory, configured, { disposeFile: removeFixture });

  expect((await listManagedDatabaseBackups(backupDirectory)).map((entry) => entry.fileName)).toEqual([
    'manual-2026-08-13_10-00-00-000.db',
    'manual-2026-08-12_08-00-00-000.db'
  ]);
});

it('changes only the capacity gap when the saved tier priority changes', async () => {
  await writeFixture('manual-2026-08-12_08-00-00-000.db', 10, '2026-08-12T08:00:00.000Z');
  await writeFixture('manual-2026-08-13_09-00-00-000.db', 10, '2026-08-13T09:00:00.000Z');
  await writeFixture('manual-2026-08-13_10-00-00-000.db', 10, '2026-08-13T10:00:00.000Z');
  const configured = {
    ...settings(20),
    daily_max_count: 2,
    hourly_max_count: 2,
    retention_priority: ['hourly', 'daily', 'weekly', 'monthly'] as NativeBackupSettings['retention_priority']
  };

  await pruneManagedDatabaseBackups(backupDirectory, configured, { disposeFile: removeFixture });

  expect((await listManagedDatabaseBackups(backupDirectory)).map((entry) => entry.fileName)).toEqual([
    'manual-2026-08-13_10-00-00-000.db',
    'manual-2026-08-13_09-00-00-000.db'
  ]);
});

function settings(totalSizeLimitBytes: number): NativeBackupSettings {
  return {
    schema_version: 3, defaults_version: 2, overridden_fields: [],
    daily_max_count: 0, hourly_max_count: 0, monthly_max_count: 0, weekly_max_count: 0,
    backup_dir: backupDirectory, extra_backup_dir: '', extra_backup_max_count: 10,
    retention_priority: ['hourly', 'daily', 'weekly', 'monthly'], safety_max_count: 1,
    total_size_limit_bytes: totalSizeLimitBytes, updated_at: '2026-08-12T00:00:00.000Z'
  };
}

async function removeFixture(filePath: string) {
  await fs.rm(filePath, { force: true });
}

async function writeFixture(fileName: string, size: number, updatedAt: string) {
  const filePath = path.join(backupDirectory, fileName);
  await fs.writeFile(filePath, Buffer.alloc(size, 1));
  await fs.utimes(filePath, new Date(updatedAt), new Date(updatedAt));
}
