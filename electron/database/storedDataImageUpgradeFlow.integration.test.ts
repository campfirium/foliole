// @vitest-environment node
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let appRoot = '';
vi.mock('../ipc/paths.js', () => ({ resolveAppPaths: () => ({
  app_data_dir: path.join(appRoot, 'app'), app_cache_dir: path.join(appRoot, 'cache'),
  app_config_dir: path.join(appRoot, 'config'), app_log_dir: path.join(appRoot, 'logs'),
  documents_dir: path.join(appRoot, 'Documents')
}) }));
vi.mock('node:worker_threads', async (original) => {
  const native = await original<typeof import('node:worker_threads')>();
  return { ...native, Worker: class extends native.Worker {
    constructor(url: URL, options: import('node:worker_threads').WorkerOptions) {
      super(new URL(url.href.replace(/\.js$/u, '.ts')), { ...options,
        execArgv: ['--experimental-loader', './scripts/android/ts-js-extension-loader.mjs', '--experimental-transform-types'] });
    }
  } };
});

import { DATABASE_SCHEMA_VERSION } from '../../lib/core/database/migrations.js';
import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';

import { restoreApplicationDatabaseBackup } from './backupRestore.js';
import { closeDatabaseConnection, openDatabaseConnection, resolveDatabasePath } from './connection.js';
import * as upgradeStatus from './databaseUpgradeStatus.js';
import { waitForManagedSafetySnapshotSettlements } from './managedSafetySnapshots.js';
import { initializeDatabase } from './migrate.js';
import { resolveRuntimeDataPaths } from './runtimeDataPaths.js';
import * as searchAliasMirror from './searchAliasMirror.js';
import { upgradeLibraryBeforeStartup } from './startupLibraryUpgrade.js';
import { storedDataImageMigrationTarget } from './storedDataImageMigrationVersion.js';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+yZB8AAAAASUVORK5CYII=';
const BODY = `start\n\n![One](data:image/png;base64,${PNG})\n\ntail`;
const WRITTEN = '2026-08-01T00:00:00.000Z';
const OLDER = storedDataImageMigrationTarget() - 1;

beforeEach(async () => { appRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'foliole-image-upgrade-')); });
afterEach(async () => {
  vi.restoreAllMocks();
  await waitForManagedSafetySnapshotSettlements();
  closeDatabaseConnection();
  await fs.rm(appRoot, { recursive: true, force: true });
});

function seedOlderLibrary() {
  const connection = initializeDatabase();
  upsertNodeSnapshot(connection.driver, { nodeId: 'topic', kind: 'topic', title: 'topic', content: BODY,
    parentNodeId: null, isTitleManual: true, reveal: null, anchorLink: null, position: 0,
    createdAt: WRITTEN, updatedAt: WRITTEN });
  connection.sqlite.pragma(`user_version = ${OLDER}`);
  return connection;
}

function readStored(dbPath = resolveDatabasePath()) {
  const sqlite = new Database(dbPath, { readonly: true });
  try {
    return { version: sqlite.pragma('user_version', { simple: true }), ...sqlite.prepare(
      "SELECT content, updated_at, current_version_id FROM nodes WHERE id = 'topic'").get() as
      { content: string; updated_at: string; current_version_id: string } };
  } finally { sqlite.close(); }
}

it('converts on the upgrade worker and counts materials for the startup window', async () => {
  seedOlderLibrary();
  closeDatabaseConnection();
  const report = vi.spyOn(upgradeStatus, 'reportDatabaseUpgradeProgress');
  await upgradeLibraryBeforeStartup(() => undefined);

  expect(readStored()).toMatchObject({ version: DATABASE_SCHEMA_VERSION, updated_at: WRITTEN });
  expect(readStored().content).toContain('](asset://');
  expect(report).toHaveBeenLastCalledWith({ from: 0, to: 1, version: 1 });
}, 60_000);

it('reports a failed image migration instead of running it again on the main thread', async () => {
  seedOlderLibrary();
  closeDatabaseConnection();
  const { assetsDir } = resolveRuntimeDataPaths();
  await fs.rm(assetsDir, { recursive: true, force: true });
  await fs.writeFile(assetsDir, 'occupied');

  await expect(upgradeLibraryBeforeStartup(() => undefined)).rejects.toThrow(/EEXIST|ENOTDIR/);
  expect(readStored()).toMatchObject({ version: OLDER, content: BODY });
}, 60_000);

it('converts a restored older backup inside the restored library sync generation', async () => {
  vi.spyOn(searchAliasMirror, 'startSearchAliasMirror').mockResolvedValue(undefined);
  const connection = seedOlderLibrary();
  const backupPath = path.join(appRoot, 'older-backup.db');
  await connection.sqlite.backup(backupPath);
  connection.sqlite.pragma(`user_version = ${storedDataImageMigrationTarget()}`);

  await restoreApplicationDatabaseBackup({ sourcePath: backupPath });

  const stored = readStored();
  expect(stored.content).toContain('](asset://');
  expect(stored.updated_at).toBe(WRITTEN);
  const sqlite = openDatabaseConnection().sqlite;
  expect(sqlite.prepare('SELECT body_text FROM node_sync_versions WHERE version_id = ?')
    .get(stored.current_version_id)).toEqual({ body_text: stored.content });
  expect(readStored(backupPath)).toMatchObject({ version: OLDER, content: BODY });
}, 60_000);
