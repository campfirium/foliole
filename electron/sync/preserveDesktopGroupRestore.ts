import { loadBackupSettings, resolveManagedBackupDirectory } from '../database/backupSettings.js';
import { openDatabaseConnection, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { createManagedSafetySnapshotWithBackup } from '../database/managedSafetySnapshots.js';
import { loadDesktopSyncGroupRestoreState } from '../database/syncGroupRestoreState.js';

/** Preserve the receiver's current library before the complete identity replacement. */
export async function preserveDesktopIdentityRestore(groupId: string, restoreId: string) {
  await runWithDatabaseConnectionOwner(async () => {
    const connection = openDatabaseConnection();
    const restore = loadDesktopSyncGroupRestoreState(connection.driver, groupId);
    if (!restore || restore.applied || restore.event.restore_id !== restoreId) return;
    await preserveCurrentLibrary(connection);
  });
}

/** A merging join changes the whole group and cannot be undone, so the library is saved first. */
export async function preserveDesktopLibraryBeforeMerge() {
  await runWithDatabaseConnectionOwner(() => preserveCurrentLibrary(openDatabaseConnection()));
}

async function preserveCurrentLibrary(connection: ReturnType<typeof openDatabaseConnection>) {
  const snapshot = await createManagedSafetySnapshotWithBackup({
    destinationDirectory: resolveManagedBackupDirectory(loadBackupSettings()), reason: 'pre-restore',
    sourceDatabase: connection.sqlite, sourcePath: connection.dbPath
  });
  snapshot.release();
}
