import Database from 'better-sqlite3';

import {
  clearDatabaseConnectionUnavailable, closeDatabaseConnection, markDatabaseConnectionUnavailable,
  type DatabaseConnection
} from './connection.js';
import { clearDatabaseUpgradeProgress, reportDatabaseUpgradeProgress } from './databaseUpgradeStatus.js';
import { DatabaseUpgradeWorkerError, runDatabaseUpgradeWorker } from './databaseUpgradeWorkerClient.js';
import { resolveRuntimeDataPaths } from './runtimeDataPaths.js';
import { migrateStoredDataImages } from './storedDataImageMigration.js';
import { needsStoredDataImageMigration } from './storedDataImageMigrationVersion.js';

/** Read before the restore candidate is upgraded, which stamps the current version on it. */
export function backupNeedsStoredDataImageMigration(databasePath: string) {
  const sqlite = new Database(databasePath, { fileMustExist: true, readonly: true });
  try {
    return needsStoredDataImageMigration(sqlite.pragma('user_version', { simple: true }) as number);
  } finally { sqlite.close(); }
}

/**
 * Runs after the restore has started a new sync generation, so converted materials belong to it.
 * `reopen` returns the main connection the worker had to release.
 */
export async function convertRestoredLibraryDataImages(restored: DatabaseConnection, hostName: string,
  reopen: () => DatabaseConnection) {
  const input = { assetsDir: resolveRuntimeDataPaths().assetsDir, dbPath: restored.dbPath, hostName,
    scope: 'restored-library-images' as const, snapshotPath: null };
  closeDatabaseConnection();
  markDatabaseConnectionUnavailable(new Error('database_upgrade_in_progress'));
  let converted = false;
  try {
    await runDatabaseUpgradeWorker(input, reportDatabaseUpgradeProgress);
    converted = true;
  } catch (error) {
    if (error instanceof DatabaseUpgradeWorkerError && !error.retryOnMainThread) throw error;
    console.error('[backup] background image migration unavailable; using the main connection', error);
  } finally {
    clearDatabaseUpgradeProgress();
    clearDatabaseConnectionUnavailable();
  }
  const reopened = reopen();
  if (!converted) reopened.driver.transaction(() => migrateStoredDataImages(reopened, input));
  return reopened;
}
