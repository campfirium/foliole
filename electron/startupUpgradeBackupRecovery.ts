import { app, dialog, type BrowserWindow } from 'electron';

import { isBackupFolderUsable, requestUpgradeBackupOnThisComputer, UpgradeBackupFolderError } from './database/upgradeBackupLocation.js';
import { loadStartupDialogCopy } from './startupDialogCopy.js';

/** The upgrade needs a backup first; an unplugged drive should not leave the user with only an error page. */
export async function recoverStartupUpgradeBackup(error: unknown, window: BrowserWindow) {
  if (!(error instanceof UpgradeBackupFolderError)) return false;
  const { copy } = loadStartupDialogCopy();
  while (!window.isDestroyed()) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'error', title: copy.backupFolderTitle, message: copy.backupFolderTitle,
      detail: [copy.backupFolderExplanation, copy.backupFolder(error.directory), copy.libraryUnchanged].join('\n\n'),
      buttons: [copy.tryAgain, copy.backUpHere, copy.quit], defaultId: 0, cancelId: 2, noLink: true
    });
    if (window.isDestroyed()) return false;
    if (response === 0 && !isBackupFolderUsable(error.directory)) continue;
    if (response === 1) requestUpgradeBackupOnThisComputer();
    if (response !== 2) app.relaunch();
    app.quit();
    return true;
  }
  return false;
}
