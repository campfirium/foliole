import { SEED_ATTACHMENT_PARSE_QUEUE } from '../../lib/core/database/attachmentDemandSchema.js';

import { retainReadwiseOwnerAfterBackupRestore } from './backupRestoreReadwiseOwner.js';
import { finishLocalOnlyBackupRestore } from './backupRestoreSyncSelection.js';
import { reapplyBackupSettingsAfterRestore } from './backupSettings.js';
import { openDatabaseConnection } from './connection.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';
import { initializeDatabase } from './migrate.js';
import { convertRestoredLibraryDataImages } from './restoredLibraryDataImages.js';
import { rebuildRestoredLibrarySearchIndex } from './restoredLibrarySearchIndex.js';
import { startSearchAliasMirror } from './searchAliasMirror.js';
import {
  captureBackupRestoreHostSettings,
  captureCurrentSyncGroupForBackupRestore,
  finishSyncGroupBackupRestore
} from './syncGroupBackupRestore.js';
import {
  clearUnfinishedBackupRestore,
  loadUnfinishedBackupRestore,
  type BackupRestoreCompletion
} from './unfinishedBackupRestore.js';

/** Every step can run again: the mark is cleared last, so an interrupted run starts over from the same facts. */
export async function completeRestoredLibrary(completion: BackupRestoreCompletion) {
  const restored = await finishRestoredLibrary(completion);
  await rebuildRestoredLibrarySearchIndex(restored);
  if (completion.backupSettings) reapplyBackupSettingsAfterRestore(completion.backupSettings);
  await startSearchAliasMirror('restore');
  retainReadwiseOwnerAfterBackupRestore(completion.wasLocalReadwiseOwner);
  clearUnfinishedBackupRestore(restored.driver);
  return restored;
}

/** Until this has run, the library still carries the sync identity stored in the backup. */
export async function finishInterruptedBackupRestore() {
  const completion = loadUnfinishedBackupRestore(openDatabaseConnection().driver);
  if (!completion) return false;
  console.warn('[backup] finishing a restore that was interrupted', { restoredAt: completion.restoredAt });
  await completeRestoredLibrary(completion);
  return true;
}

async function finishRestoredLibrary({ convertImages, restoredAt, selection: saved }: BackupRestoreCompletion) {
  const restored = initializeRestoredLibrary();
  // Read after the upgrade, so an older backup's group is already in the current format.
  const selection = saved ?? { snapshot: captureCurrentSyncGroupForBackupRestore(restored.driver),
    host: captureBackupRestoreHostSettings(restored.driver), mode: 'pause' as const };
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
