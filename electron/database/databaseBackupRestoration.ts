import path from 'node:path';

import { SEED_ATTACHMENT_PARSE_QUEUE } from '../../lib/core/database/attachmentDemandSchema.js';
import { readForegroundTimePreservation } from '../../lib/core/database/foregroundTimeRestore.js';
import type { BackupRestoreSyncChoice } from '../../lib/platform/backupRestoreSyncContract.js';

import { retainReadwiseOwnerAfterBackupRestore } from './backupRestoreReadwiseOwner.js';
import { snapshotBackupRestoreSource } from './backupRestoreSourceSnapshot.js';
import { selectBackupRestoreSync, finishLocalOnlyBackupRestore } from './backupRestoreSyncSelection.js';
import {
  loadBackupSettings,
  reapplyBackupSettingsAfterRestore,
  resolveManagedBackupDirectory
} from './backupSettings.js';
import { createBetterSqliteDbPort } from './betterSqliteDbPort.js';
import {
  clearDatabaseConnectionUnavailable,
  closeDatabaseConnection,
  openDatabaseConnection
} from './connection.js';
import { createDatabaseRestoreArtifacts, type DatabaseRestoreArtifacts } from './databaseRestoreArtifacts.js';
import { recoverCurrentDatabaseAfterRestoreFailure } from './databaseRestoreRecovery.js';
import { prepareForegroundTimeBackupCandidate } from './foregroundTimeBackupCandidate.js';
import { withDesktopForegroundTimeMaintenance } from './foregroundTimeMaintenance.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';
import {
  createManagedSafetySnapshotWithBackup,
  type ManagedSafetySnapshot
} from './managedSafetySnapshots.js';
import { initializeDatabase } from './migrate.js';
import { loadReadwiseHostAssignment } from './readwiseHostAssignment.js';
import { backupNeedsStoredDataImageMigration, convertRestoredLibraryDataImages } from './restoredLibraryDataImages.js';
import { rebuildRestoredLibrarySearchIndex } from './restoredLibrarySearchIndex.js';
import { startSearchAliasMirror } from './searchAliasMirror.js';
import { restoreSqliteDatabase, type SqliteRestoreResult } from './sqliteBackupRestore.js';
import { verifySqliteDatabaseFileOffMainThread } from './sqliteFileOffMainThread.js';
import {
  finishSyncGroupBackupRestore
} from './syncGroupBackupRestore.js';

export async function restoreDatabaseBackupInMaintenance(
  sourcePath: string, restoredAt = new Date().toISOString(), choice?: BackupRestoreSyncChoice
): Promise<SqliteRestoreResult> {
  return withDesktopForegroundTimeMaintenance(() => restoreBackup(sourcePath, restoredAt, choice));
}

async function restoreBackup(sourcePath: string, restoredAt: string, choice?: BackupRestoreSyncChoice): Promise<SqliteRestoreResult> {
  const connection = openDatabaseConnection();
  const foregroundTime = await readForegroundTimePreservation(createBetterSqliteDbPort(connection.sqlite));
  const targetPath = connection.dbPath;
  const wasLocalReadwiseOwner = loadReadwiseHostAssignment().is_active;
  const backupSettings = loadBackupSettings();
  const backupDirectory = resolveManagedBackupDirectory(backupSettings);
  const artifacts = createDatabaseRestoreArtifacts();
  let safetySnapshot: ManagedSafetySnapshot | null = null;
  let connectionClosed = false;
  let replacementComplete = false;
  try {
    const databasePath = await snapshotBackupRestoreSource(artifacts, sourcePath, path.dirname(targetPath));
    await verifySqliteDatabaseFileOffMainThread(databasePath);
    const selection = await selectBackupRestoreSync({ sourcePath, databasePath,
      targetPath, current: connection.driver, ...(choice ? { choice } : {}) });
    const convertImages = backupNeedsStoredDataImageMigration(databasePath);
    await prepareForegroundTimeBackupCandidate(databasePath, foregroundTime, loadOrCreateDesktopHostName());
    safetySnapshot = await createManagedSafetySnapshotWithBackup({
      destinationDirectory: backupDirectory,
      reason: 'pre-restore',
      sourceDatabase: connection.sqlite,
      sourcePath: targetPath
    });
    await verifySqliteDatabaseFileOffMainThread(databasePath);
    closeDatabaseConnection();
    connectionClosed = true;
    const result = await replaceWithVerifiedCandidate(databasePath, targetPath, artifacts);
    replacementComplete = true;
    const restored = await finishRestoredLibrary(selection, restoredAt, convertImages);
    await rebuildRestoredLibrarySearchIndex(restored);
    reapplyBackupSettingsAfterRestore(backupSettings);
    await startSearchAliasMirror('restore');
    retainReadwiseOwnerAfterBackupRestore(wasLocalReadwiseOwner);
    clearDatabaseConnectionUnavailable();
    return { ...result, sourcePath: path.resolve(sourcePath) };
  } catch (error) {
    if (!connectionClosed || !safetySnapshot) {
      console.error('[backup] restore failed before database replacement', error);
      throw restoreFailure('unchanged', error);
    }
    await recoverCurrentDatabaseAfterRestoreFailure({
      artifacts,
      error,
      replacementComplete,
      safetySnapshot,
      targetPath
    });
    await resumeRecoveredSearchAliasMirror();
    throw restoreFailure('restored', error);
  } finally {
    await finishRestoreArtifacts(artifacts, {
      backupDirectory, replacementComplete, settings: backupSettings,
      snapshot: safetySnapshot, sourcePath
    });
  }
}

/** The candidate was checked off the main thread just before the connection closed. */
function replaceWithVerifiedCandidate(databasePath: string, targetPath: string, artifacts: DatabaseRestoreArtifacts) {
  return restoreSqliteDatabase({
    sourcePath: databasePath, sourceVerified: true, targetPath, onTemporaryDatabase: artifacts.trackCandidate
  });
}

function restoreFailure(state: 'unchanged' | 'restored', error: unknown) {
  const outcome = state === 'unchanged' ? 'is unchanged' : 'has been restored';
  const reason = error instanceof Error ? error.message : String(error);
  return new Error(`The selected backup was not restored. Your current library ${outcome}.\nReason: ${reason}`);
}

async function resumeRecoveredSearchAliasMirror() {
  await startSearchAliasMirror().catch((error) => {
    console.error('[backup] current library recovered but search alias watcher could not restart', error);
  });
}

async function finishRestoreArtifacts(artifacts: DatabaseRestoreArtifacts,
  args: Parameters<DatabaseRestoreArtifacts['finish']>[0]) {
  await artifacts.finish(args).catch((error) => {
    artifacts.preserve();
    args.snapshot?.release();
    console.error('[backup] restore outcome preserved; temporary cleanup failed', error);
  });
}

async function finishRestoredLibrary(selection: Awaited<ReturnType<typeof selectBackupRestoreSync>>,
  restoredAt: string, convertImages: boolean) {
  const restored = initializeRestoredLibrary();
  if (selection.snapshot) finishSyncGroupBackupRestore(restored.driver, selection.snapshot, restoredAt,
    selection.mode === 'pause' ? 'pause' : 'overwrite');
  else finishLocalOnlyBackupRestore(restored.driver, selection.host);
  if (!convertImages) return restored;
  return convertRestoredLibraryDataImages(restored, loadOrCreateDesktopHostName(), initializeRestoredLibrary);
}

function initializeRestoredLibrary() {
  const restored = initializeDatabase(undefined, { deferSearchIndex: true, recovery: 'fail' });
  restored.sqlite.exec(SEED_ATTACHMENT_PARSE_QUEUE);
  return restored;
}
