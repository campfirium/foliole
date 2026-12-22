import { constants, existsSync, promises as fs } from 'node:fs';
import path from 'node:path';

import Database from 'better-sqlite3';

import { DATABASE_SCHEMA_VERSION } from '../../lib/core/database/migrations.js';
import { NUMBERED_MIGRATION_BASE_VERSION } from '../../lib/core/database/numberedMigrations.js';
import type { NativeBackupSettings } from '../../lib/platform/nativeBackupContract.js';
import { resolveBootstrapLibraryPaths } from '../ipc/libraryPathBootstrap.js';

import { listManagedDatabaseBackups } from './backupCatalog.js';
import { isBackupDirectoryPath } from './backupDirectoryPaths.js';
import { snapshotBackupRestoreSource } from './backupRestoreSourceSnapshot.js';
import { normalizeBackupSettings } from './backupSettings.js';
import { closeDatabaseConnection } from './connection.js';
import { createDatabaseRestoreArtifacts } from './databaseRestoreArtifacts.js';
import { buildCorruptedDatabasePath, SQLITE_RECOVERY_SUFFIXES } from './integrity.js';
import { backupNeedsStoredDataImageMigration } from './restoredLibraryDataImages.js';
import { restoreSqliteDatabase } from './sqliteBackupRestore.js';
import { verifySqliteDatabaseFileOffMainThread } from './sqliteFileOffMainThread.js';
import { markBackupRestoreUnfinished } from './unfinishedBackupRestore.js';

/** The settings page is often still readable in a damaged library; without it the default folder is used. */
export function readDamagedLibraryBackupSettings(databasePath: string): NativeBackupSettings | null {
  let sqlite: Database.Database | null = null;
  try {
    sqlite = new Database(databasePath, { fileMustExist: true, readonly: true });
    const value = sqlite.prepare("SELECT value FROM settings WHERE key = 'backup_settings'").pluck().get();
    const settings = typeof value === 'string' ? normalizeBackupSettings(JSON.parse(value)) : null;
    return settings && isBackupDirectoryPath(settings.backup_dir) ? settings : null;
  } catch {
    return null;
  } finally {
    sqlite?.close();
  }
}

export async function findLatestBackupForDamagedLibrary(databasePath: string) {
  // The usual lookup reads settings from the library, which is the file that cannot be opened.
  const local = path.join(resolveBootstrapLibraryPaths().library_home, 'Backups');
  const chosen = readDamagedLibraryBackupSettings(databasePath)?.backup_dir;
  const lists = await Promise.all([...new Set([local, ...(chosen ? [chosen] : [])])].map((directory) =>
    listManagedDatabaseBackups(directory).catch((error) => {
      console.error('[backup] could not list a backup folder', { directory, error });
      return [];
    })));
  const latest = lists.flat().sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))[0] ?? null;
  return { directory: local, latest };
}

/**
 * Puts a backup in place of a library that can no longer be opened. The next start finishes the restore and
 * leaves device sync paused, because the damaged file cannot be trusted to say how this device was syncing.
 */
export async function restoreBackupOverDamagedLibrary(sourcePath: string, databasePath: string,
  restoredAt = new Date().toISOString()) {
  closeDatabaseConnection();
  const artifacts = createDatabaseRestoreArtifacts();
  try {
    const candidate = await snapshotBackupRestoreSource(artifacts, sourcePath, path.dirname(databasePath));
    await verifySqliteDatabaseFileOffMainThread(candidate);
    assertRestorableLibrary(candidate);
    markBackupRestoreUnfinished(candidate, {
      backupSettings: readDamagedLibraryBackupSettings(databasePath),
      convertImages: backupNeedsStoredDataImageMigration(candidate),
      restoredAt, selection: null, wasLocalReadwiseOwner: false
    });
    const keptPath = await copyDamagedLibrary(databasePath);
    // A journal left by the damaged file would be replayed into its replacement.
    await fs.rm(`${databasePath}-journal`, { force: true });
    await restoreSqliteDatabase({ sourcePath: candidate, targetPath: databasePath,
      onTemporaryDatabase: artifacts.trackCandidate });
    return keptPath;
  } finally {
    await artifacts.finishTemporary().catch((error) => {
      console.error('[backup] temporary restore files could not be removed', error);
    });
  }
}

/** Copied, not moved: a crash before the replacement must not leave a missing library that starts out empty. */
async function copyDamagedLibrary(databasePath: string) {
  const keptPath = buildCorruptedDatabasePath(databasePath);
  await fs.mkdir(path.dirname(keptPath), { recursive: true });
  for (const suffix of SQLITE_RECOVERY_SUFFIXES) {
    if (existsSync(`${databasePath}${suffix}`)) {
      await fs.copyFile(`${databasePath}${suffix}`, `${keptPath}${suffix}`, constants.COPYFILE_FICLONE);
    }
  }
  return keptPath;
}

function assertRestorableLibrary(filePath: string) {
  const sqlite = new Database(filePath, { fileMustExist: true, readonly: true });
  try {
    const version = sqlite.pragma('user_version', { simple: true }) as number;
    const hasTopics = sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'nodes'").get();
    if (!hasTopics || version < NUMBERED_MIGRATION_BASE_VERSION || version > DATABASE_SCHEMA_VERSION) {
      throw new Error(`backup_restore_library_unsupported: version ${version}`);
    }
  } finally { sqlite.close(); }
}
