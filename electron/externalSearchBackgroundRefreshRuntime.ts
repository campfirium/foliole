import { app, BrowserWindow } from 'electron';

import { runDesktopDatabaseWrite } from './database/desktopDatabaseWriteQueue.js';
import { loadExternalSearchFolders } from './database/externalSearchFolders.js';
import { forgetExpiredDesktopExternalFolders } from './database/syncGroupMemberStateReads.js';
import { externalFolderScans } from './externalFolderScanRuntime.js';
import { createExternalSearchBackgroundRefreshController } from './externalSearchBackgroundRefresh.js';

const externalSearchBackgroundRefresh = createExternalSearchBackgroundRefreshController({
  readFolders: () => runDesktopDatabaseWrite('background', () => {
    forgetExpiredDesktopExternalFolders();
    return loadExternalSearchFolders();
  }),
  rebuild: () => externalFolderScans.request({ forceRead: false, manual: false })
});

export function startExternalSearchBackgroundRefresh() {
  externalSearchBackgroundRefresh.start();
  app.on('browser-window-focus', notifyExternalSearchUserActivity);
}

export function notifyExternalSearchUserActivity() {
  externalSearchBackgroundRefresh.notifyUserActivity();
}

/** Stops scans that no longer match their folder and checks the folders again. */
export function notifyExternalSearchFoldersChanged() {
  void externalFolderScans.configurationChanged()
    .catch((error) => console.error('[external-search] folder scan failed', error));
}

export function stopExternalSearchBackgroundRefresh() {
  app.removeListener('browser-window-focus', notifyExternalSearchUserActivity);
  externalSearchBackgroundRefresh.stop();
}

export function notifyExternalSearchSecondInstance() {
  if (BrowserWindow.getAllWindows().length > 0) {
    notifyExternalSearchUserActivity();
  }
}

export async function pauseExternalSearchBackgroundRefresh() {
  await externalSearchBackgroundRefresh.pause();
  await externalFolderScans.whenIdle();
}
