import { app, dialog, shell, type BrowserWindow } from 'electron';

import { findLatestBackupForDamagedLibrary, restoreBackupOverDamagedLibrary } from './database/damagedLibraryRestore.js';
import { LibraryFileDamagedError } from './database/integrity.js';
import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { loadStartupDialogCopy } from './startupDialogCopy.js';

/** Startup stays stopped on a damaged library until the user restores a backup or quits. */
export async function recoverStartupDamagedLibrary(error: unknown, window: BrowserWindow) {
  if (!(error instanceof LibraryFileDamagedError)) return false;
  const { copy, formatDate } = loadStartupDialogCopy();
  const { directory, latest } = await findLatestBackupForDamagedLibrary(error.databasePath);
  let restoreFailed = false;
  while (!window.isDestroyed()) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'error', title: copy.damagedTitle,
      message: restoreFailed ? copy.restoreFailedTitle : copy.damagedTitle,
      detail: [
        restoreFailed ? copy.restoreFailedExplanation : copy.damagedExplanation,
        copy.libraryFile(error.databasePath),
        ...(latest ? [copy.latestBackup(formatDate(latest.updatedAt))] : []),
        copy.damagedKept
      ].join('\n\n'),
      buttons: [copy.restore, process.platform === 'darwin' ? copy.showInFinder : copy.showInFileExplorer, copy.quit],
      defaultId: 0, cancelId: 2, noLink: true
    });
    if (window.isDestroyed()) return false;
    if (response === 2) {
      app.quit();
      return true;
    }
    if (response === 1) {
      shell.showItemInFolder(error.databasePath);
      continue;
    }
    const sourcePath = await chooseBackup(window, copy.chooseBackup, latest?.filePath ?? directory);
    if (!sourcePath) continue;
    try {
      await restoreBackupOverDamagedLibrary(sourcePath, error.databasePath);
    } catch (failure) {
      appendMainProcessDiagnosticLog('startup_damaged_library_restore_failed', { error: failure });
      restoreFailed = true;
      continue;
    }
    app.relaunch();
    app.quit();
    return true;
  }
  return false;
}

async function chooseBackup(window: BrowserWindow, buttonLabel: string, defaultPath: string) {
  const selection = await dialog.showOpenDialog(window, {
    buttonLabel, defaultPath, filters: [{ name: 'Foliole', extensions: ['db', 'gz'] }], properties: ['openFile']
  });
  return selection.canceled ? null : selection.filePaths[0] ?? null;
}
