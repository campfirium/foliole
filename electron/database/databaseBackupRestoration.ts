import path from 'node:path';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { readForegroundTimePreservation } from '../../lib/core/database/foregroundTimeRestore.js';
import type { BackupRestoreSyncChoice } from '../../lib/platform/backupRestoreSyncContract.js';
import type { NativeRestoreAttachmentNotice } from '../../lib/platform/nativeUtilityContract.js';
import { resolveAttachmentAssetsDir } from '../attachments/resourceResolver.js';

import { snapshotBackupRestoreSource } from './backupRestoreSourceSnapshot.js';
import { selectBackupRestoreSync } from './backupRestoreSyncSelection.js';
import {
  loadBackupSettings,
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
import { loadReadwiseHostAssignment } from './readwiseHostAssignment.js';
import { decideRestoreAttachmentNotice, readBackupHostName } from './restoreAttachmentNotice.js';
import { completeRestoredLibrary } from './restoredLibraryCompletion.js';
import { backupNeedsStoredDataImageMigration } from './restoredLibraryDataImages.js';
import { startSearchAliasMirror } from './searchAliasMirror.js';
import { restoreSqliteDatabase, type SqliteRestoreResult } from './sqliteBackupRestore.js';
import { verifySqliteDatabaseFileOffMainThread } from './sqliteFileOffMainThread.js';
import { markBackupRestoreUnfinished, type BackupRestoreCompletion } from './unfinishedBackupRestore.js';

export async function restoreDatabaseBackupInMaintenance(
  sourcePath: string, restoredAt = new Date().toISOString(), choice?: BackupRestoreSyncChoice
): Promise<RestoredBackupResult> {
  return withDesktopForegroundTimeMaintenance(() => restoreBackup(sourcePath, restoredAt, choice));
}

type RestoredBackupResult = SqliteRestoreResult & { attachmentNotice: NativeRestoreAttachmentNotice | null };

async function restoreBackup(sourcePath: string, restoredAt: string,
  choice?: BackupRestoreSyncChoice): Promise<RestoredBackupResult> {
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
    const completion: BackupRestoreCompletion = { backupSettings, restoredAt, selection, wasLocalReadwiseOwner,
      convertImages: backupNeedsStoredDataImageMigration(databasePath) };
    const hosts = { current: loadOrCreateDesktopHostName(), backup: readBackupHostName(databasePath) };
    await prepareForegroundTimeBackupCandidate(databasePath, foregroundTime, hosts.current);
    markBackupRestoreUnfinished(databasePath, completion);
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
    const restored = await completeRestoredLibrary(completion);
    clearDatabaseConnectionUnavailable();
    const attachmentNotice = await readRestoreAttachmentNotice(restored.driver, hosts.backup, hosts.current);
    return { ...result, sourcePath: path.resolve(sourcePath), attachmentNotice };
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

/** A hint for the completion dialog only: failing to work it out never fails a finished restore. */
async function readRestoreAttachmentNotice(driver: DatabaseDriver, backupHostName: string | null,
  currentHostName: string) {
  try {
    let assetsDir: string | null = null;
    try { assetsDir = resolveAttachmentAssetsDir(); } catch { assetsDir = null; }
    return await decideRestoreAttachmentNotice({ driver, backupHostName, currentHostName, assetsDir });
  } catch (error) {
    console.warn('[backup] could not check attachment files after restore', error);
    return null;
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
