// @vitest-environment node

import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';


let mockedAppDataDir = '/tmp/foliole-backup-extra-tests';
let mockedDocumentsDir = '/tmp/foliole-backup-extra-documents';

vi.mock('../ipc/paths.js', () => ({
  resolveAppPaths: () => ({
    app_data_dir: mockedAppDataDir,
    app_cache_dir: path.join(mockedAppDataDir, 'cache'),
    app_config_dir: path.join(mockedAppDataDir, 'config'),
    documents_dir: mockedDocumentsDir,
    app_log_dir: path.join(mockedAppDataDir, 'logs')
  })
}));
vi.mock('./backupFileDisposition.js', () => ({
  moveManagedBackupToTrash: async (filePath: string) => {
    const { rm } = await import('node:fs/promises');
    await rm(filePath, { force: true });
  }
}));

import { reconcileAutomaticDatabaseBackups } from './backupRestore.js';
import { loadBackupSettings, resolveManagedBackupDirectory, saveBackupSettings } from './backupSettings.js';
import { closeDatabaseConnection } from './connection.js';
import { loadCurrentExtraBackupStatus, retryExtraBackupCopyNow } from './extraBackupSync.js';
import { initializeDatabase } from './migrate.js';

let tempRoot = '';

beforeEach(async () => {
  tempRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-backup-extra-'));
  mockedAppDataDir = path.join(tempRoot, 'app-data');
  mockedDocumentsDir = path.join(tempRoot, 'Documents');
  initializeDatabase();
});

afterEach(async () => {
  closeDatabaseConnection();
  await fs.rm(tempRoot, { recursive: true, force: true });
});

const DAILY_ONLY = { daily_max_count: 1, hourly_max_count: 0, monthly_max_count: 0, weekly_max_count: 0 };
const AUTO_NAME = 'foliole-auto-260402-101500.db.gz';

async function blockExtraLocation() {
  const extraDir = path.join(tempRoot, 'CloudBackups');
  await fs.writeFile(extraDir, 'a file where the folder should be');
  saveBackupSettings({ ...DAILY_ONLY, extra_backup_dir: extraDir });
  return extraDir;
}

async function restoreExtraLocation(extraDir: string) {
  await fs.rm(extraDir, { force: true });
  await fs.mkdir(extraDir, { recursive: true });
}

async function currentStatus() {
  return loadCurrentExtraBackupStatus();
}

it('catches up the newest backup once the extra location comes back, without changing the library', async () => {
  const extraDir = await blockExtraLocation();
  const primaryDir = resolveManagedBackupDirectory(loadBackupSettings());

  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  await expect(fs.stat(path.join(primaryDir, AUTO_NAME))).resolves.toBeDefined();
  expect(await currentStatus()).toEqual({ configured: true, lastSuccessAt: null, pending: true, problem: 'unavailable' });

  await restoreExtraLocation(extraDir);
  // Same cadence bucket, library untouched: this is what used to be skipped for good.
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 45, 0));

  await expect(fs.stat(path.join(extraDir, AUTO_NAME))).resolves.toBeDefined();
  const status = await currentStatus();
  expect(status).toMatchObject({ configured: true, pending: false, problem: null });
  expect(status.lastSuccessAt).toEqual(expect.any(String));
  await expect(fs.stat(path.join(primaryDir, AUTO_NAME))).resolves.toBeDefined();
});

it('tries a pending copy once per reconcile and keeps it pending while the location stays broken', async () => {
  const extraDir = await blockExtraLocation();
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 30, 0));
  expect(await currentStatus()).toMatchObject({ pending: true, problem: 'unavailable' });
  expect((await fs.stat(extraDir)).isFile()).toBe(true);
});

it('retries from the settings page and copies only the newest ordinary backup', async () => {
  const extraDir = await blockExtraLocation();
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  await restoreExtraLocation(extraDir);

  const status = await retryExtraBackupCopyNow();

  expect(status).toMatchObject({ pending: false, problem: null });
  expect((await fs.readdir(extraDir)).filter((name) => /\.db(?:\.gz)?$/u.test(name))).toEqual([AUTO_NAME]);
  await expect(retryExtraBackupCopyNow()).resolves.toMatchObject({ pending: false, problem: null });
});

it('reports an unconfirmed history before any copy is recorded', async () => {
  saveBackupSettings({ extra_backup_dir: path.join(tempRoot, 'Fresh') });
  expect(await currentStatus()).toEqual({ configured: true, lastSuccessAt: null, pending: false, problem: null });
});

it('keeps a same-named external file and says so instead of showing success', async () => {
  const extraDir = path.join(tempRoot, 'CloudBackups');
  await fs.mkdir(extraDir, { recursive: true });
  await fs.writeFile(path.join(extraDir, AUTO_NAME), 'someone else wrote this');
  saveBackupSettings({ ...DAILY_ONLY, extra_backup_dir: extraDir });

  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));

  expect(await fs.readFile(path.join(extraDir, AUTO_NAME), 'utf8')).toBe('someone else wrote this');
  expect(await currentStatus()).toMatchObject({ lastSuccessAt: null, pending: true, problem: 'name_conflict' });
});

it('does not apply an old pending copy to a newly chosen location', async () => {
  await blockExtraLocation();
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  const newDir = path.join(tempRoot, 'OtherBackups');
  saveBackupSettings({ extra_backup_dir: newDir });

  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 45, 0));

  await expect(fs.readdir(newDir)).rejects.toMatchObject({ code: 'ENOENT' });
  expect(await currentStatus()).toEqual({ configured: true, lastSuccessAt: null, pending: false, problem: null });
});

it('stops retrying once automatic backups are turned off', async () => {
  const extraDir = await blockExtraLocation();
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  await restoreExtraLocation(extraDir);
  saveBackupSettings({ daily_max_count: 0, hourly_max_count: 0, monthly_max_count: 0, weekly_max_count: 0 });

  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 45, 0));

  expect(await fs.readdir(extraDir)).toEqual([]);
});

it('reports a source that was cleaned up instead of copying nothing as success', async () => {
  const extraDir = await blockExtraLocation();
  const primaryDir = resolveManagedBackupDirectory(loadBackupSettings());
  await reconcileAutomaticDatabaseBackups(new Date(2026, 3, 2, 10, 15, 0));
  await fs.rm(path.join(primaryDir, AUTO_NAME));
  await restoreExtraLocation(extraDir);

  await retryExtraBackupCopyNow();

  expect(await fs.readdir(extraDir)).toEqual([]);
  expect(await currentStatus()).toMatchObject({ lastSuccessAt: null, pending: false, problem: 'source_missing' });
});
