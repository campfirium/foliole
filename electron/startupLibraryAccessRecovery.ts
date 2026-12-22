import fs from 'node:fs';
import path from 'node:path';

import { app, dialog, type BrowserWindow } from 'electron';

import { appendMainProcessDiagnosticLog } from './diagnostics/mainProcessDiagnostics.js';
import { isImportAccessDenied } from './ipc/importAccessError.js';
import { resolveBootstrapLibraryPaths } from './ipc/libraryPathBootstrap.js';
import { persistSecurityScopedBookmark, shouldRequestSecurityScopedBookmarks } from './securityScopedBookmarks.js';

/** A sandboxed app that lost its folder grant can only regain it when the user selects the folder again. */
export async function recoverStartupLibraryAccess(window: BrowserWindow) {
  if (!shouldRequestSecurityScopedBookmarks() || window.isDestroyed()) return false;
  const libraryHome = resolveBootstrapLibraryPaths().library_home;
  if (!isFolderAccessDenied(libraryHome)) return false;
  appendMainProcessDiagnosticLog('startup_library_access_denied', { libraryHome });

  let message = 'Foliole no longer has permission to open your library folder';
  while (!window.isDestroyed()) {
    const { response } = await dialog.showMessageBox(window, {
      type: 'error', title: 'Library folder needs permission', message,
      detail: [
        `Library folder: ${libraryHome}`,
        'Your library has not been changed. Choose this folder again to restore access.',
        'Foliole will restart after you choose it.'
      ].join('\n\n'),
      buttons: ['Choose Folder…', 'Cancel'], defaultId: 0, cancelId: 1, noLink: true
    });
    if (response !== 0 || window.isDestroyed()) return false;
    const selection = await dialog.showOpenDialog(window, {
      buttonLabel: 'Choose',
      defaultPath: path.dirname(libraryHome),
      message: `Choose the “${path.basename(libraryHome)}” folder.`,
      properties: ['openDirectory'],
      securityScopedBookmarks: true
    });
    const selectedPath = selection.filePaths[0];
    const bookmark = selection.bookmarks?.[0];
    if (selection.canceled || !selectedPath) continue;
    if (bookmark && containsFolder(selectedPath, libraryHome) && !isFolderAccessDenied(libraryHome)) {
      persistSecurityScopedBookmark(selectedPath, bookmark);
      app.relaunch();
      app.quit();
      return true;
    }
    message = 'The folder you chose does not give access to your library';
  }
  return false;
}

function containsFolder(parent: string, folder: string) {
  const relative = path.relative(parent.normalize('NFC'), folder.normalize('NFC'));
  return relative === '' || (!path.isAbsolute(relative) && relative.split(path.sep)[0] !== '..');
}

function isFolderAccessDenied(folder: string) {
  try {
    fs.readdirSync(folder);
    return false;
  } catch (error) {
    return isImportAccessDenied(error);
  }
}
