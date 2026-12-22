// @vitest-environment node
import { existsSync, promises as fs, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let root = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(root, 'data'), app_cache_dir: path.join(root, 'cache'),
  app_config_dir: path.join(root, 'config'), app_log_dir: path.join(root, 'logs'),
  documents_dir: path.join(root, 'Documents')
}) }));

import { FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';

import { createApplicationDatabaseBackup } from './backupRestore.js';
import { loadBackupSettings, saveBackupSettings } from './backupSettings.js';
import { closeDatabaseConnection, openDatabaseConnection } from './connection.js';
import { resolveSearchDatabasePath } from './databaseFilePaths.js';
import * as integrity from './integrity.js';
import { resolveInternalDatabaseSnapshotDirectory } from './internalSnapshots.js';
import { waitForManagedSafetySnapshotSettlements } from './managedSafetySnapshots.js';
import { DATABASE_SCHEMA_VERSION, initializeDatabase } from './migrate.js';
import { upsertNodeSnapshot } from './nodeMutations.js';
import { UpgradeBackupFolderError } from './upgradeBackupLocation.js';

beforeEach(async () => { root = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-startup-safety-')); });
afterEach(async () => {
  vi.restoreAllMocks();
  await waitForManagedSafetySnapshotSettlements();
  closeDatabaseConnection();
  await fs.rm(root, { recursive: true, force: true });
});

function libraryWithTopic() {
  const { dbPath } = initializeDatabase();
  upsertNodeSnapshot({ nodeId: 'topic', parentNodeId: null, kind: 'topic', title: 'Kept topic', content: 'Kept text',
    isTitleManual: true, reveal: null, anchorLink: null, position: 0,
    createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z' });
  closeDatabaseConnection();
  return dbPath;
}

function damageFile(filePath: string) {
  for (const suffix of ['-wal', '-shm']) if (existsSync(`${filePath}${suffix}`)) writeFileSync(`${filePath}${suffix}`, '');
  writeFileSync(filePath, Buffer.alloc(8192, 'damaged '));
}

function keptTitle() {
  return openDatabaseConnection().sqlite.prepare("SELECT title FROM nodes WHERE id = 'topic'").pluck().get();
}

const startup = () => initializeDatabase(undefined, { deferSearchIndex: true, rebindMemberIdentity: true });

function recoveredFiles(dbPath: string) {
  const directory = path.join(path.dirname(dbPath), 'recovery');
  return existsSync(directory) ? readdirSync(directory).filter((name) => name.endsWith('.db')) : [];
}

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => undefined); });

it('opens the same library when only the search index file is damaged', () => {
  const dbPath = libraryWithTopic();
  damageFile(resolveSearchDatabasePath(dbPath));
  startup();
  expect(keptTitle()).toBe('Kept topic');
  expect(recoveredFiles(dbPath)).toEqual([expect.stringMatching(/^foliole-index-corrupt-/)]);
  closeDatabaseConnection();
  startup();
  expect(recoveredFiles(dbPath)).toHaveLength(1);
});

it('opens the same library when only the Feed file is damaged', () => {
  const dbPath = libraryWithTopic();
  damageFile(path.join(path.dirname(dbPath), FEED_SIDECAR_FILE_NAME));
  startup();
  expect(keptTitle()).toBe('Kept topic');
  expect(recoveredFiles(dbPath)).toEqual([expect.stringMatching(/^foliole-feed-corrupt-/)]);
});

it('keeps an intact library when the copy made before an upgrade turns out damaged', async () => {
  const dbPath = libraryWithTopic();
  openDatabaseConnection().sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  closeDatabaseConnection();
  vi.spyOn(integrity, 'verifyDatabaseIntegrity').mockImplementationOnce(() => {
    throw new integrity.DatabaseIntegrityError('sqlite quick_check failed: damaged copy');
  });
  expect(startup).toThrow('damaged copy');
  expect(recoveredFiles(dbPath)).toEqual([]);
  expect(await fs.readdir(resolveInternalDatabaseSnapshotDirectory('unused'))).toEqual([]);
  expect(keptTitle()).toBe('Kept topic');
});

it('does not switch to an empty library when a backup finds the open one damaged', async () => {
  const dbPath = libraryWithTopic();
  damageFile(dbPath);
  await expect(createApplicationDatabaseBackup()).rejects.toThrow('not a database');
  expect(recoveredFiles(dbPath)).toEqual([]);
});

it('does not leave another full copy behind each time the same upgrade fails', async () => {
  libraryWithTopic();
  const sqlite = openDatabaseConnection().sqlite;
  sqlite.exec(`CREATE TRIGGER refuse_upgrade BEFORE UPDATE ON settings BEGIN SELECT RAISE(ABORT, 'refused'); END;
    CREATE TRIGGER refuse_upgrade_insert BEFORE INSERT ON settings BEGIN SELECT RAISE(ABORT, 'refused'); END;`);
  sqlite.prepare("DELETE FROM settings WHERE key = 'host_name'").run();
  sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  closeDatabaseConnection();
  for (let attempt = 0; attempt < 3; attempt += 1) {
    expect(startup).toThrow('refused');
    closeDatabaseConnection();
  }
  const files = await fs.readdir(resolveInternalDatabaseSnapshotDirectory('unused'));
  expect(files).toEqual([]);
  expect(openDatabaseConnection().sqlite.pragma('user_version', { simple: true })).toBe(DATABASE_SCHEMA_VERSION - 1);
});

it('reports the backup folder itself when it cannot be used for an upgrade', () => {
  libraryWithTopic();
  const drive = path.join(root, 'drive');
  saveBackupSettings({ ...loadBackupSettings(), backup_dir: path.join(drive, 'Foliole') });
  openDatabaseConnection().sqlite.pragma(`user_version = ${DATABASE_SCHEMA_VERSION - 1}`);
  closeDatabaseConnection();
  rmSync(drive, { recursive: true, force: true });
  writeFileSync(drive, 'not a folder');
  expect(startup).toThrow(UpgradeBackupFolderError);
  expect(keptTitle()).toBe('Kept topic');
});
