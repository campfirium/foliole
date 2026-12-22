import { CapacitorSQLite } from '@capacitor-community/sqlite';

import { getCompanionRuntimeCapability } from '../../companionRuntimeCapabilities';
import { getCompanionFolderBackupPort } from '../folderBackup/companionFolderBackupRuntimeRepository';
import { CompanionDatabaseManager } from '../runtime/companionDatabaseManager';
import { closeIosCompanionDatabase, runCompanionSideDatabase } from '../runtime/iosCompanionDatabaseBootstrap';

import { getCompanionBackupRestorePort } from './companionBackupRestoreRuntimeRepository';
import { setAsideCompanionLibrary } from './companionLibrarySetAside';

export interface EmptyCompanionLibraryRequest {
  /** Takes the failure page off screen, then runs the close. */
  close(task: () => Promise<void>): Promise<void>;
  hostName: string;
  replacePrevious: boolean;
}

/** Keep the library that cannot be opened and reopen the app on an empty one. No library is open at this point. */
export async function switchToEmptyCompanionLibrary({ close, hostName, replacePrevious }: EmptyCompanionLibraryRequest) {
  await close(closeIosCompanionDatabase);
  const platform = getCompanionRuntimeCapability().kind === 'ios-native' ? 'ios' : 'android';
  await setAsideCompanionLibrary({
    forgetBackupFolder: () => getCompanionFolderBackupPort().clearDirectory(),
    hostName,
    openCandidate: (database, task) =>
      runCompanionSideDatabase(new CompanionDatabaseManager(CapacitorSQLite), platform, database, task),
    port: getCompanionBackupRestorePort(),
    reload: () => window.location.reload(),
    replacePrevious
  });
}
