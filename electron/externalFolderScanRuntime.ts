import { BrowserWindow } from 'electron';

import type { NativeExternalFolderScansChange } from '../lib/platform/nativeExternalFolderScanContract.js';

import { runDesktopDatabaseWrite } from './database/desktopDatabaseWriteQueue.js';
import { loadRefreshableExternalSearchFolders } from './database/externalSearchFolders.js';
import { submitDesktopOperation } from './desktopOperations.js';
import { createExternalFolderScanTasks } from './externalFolderScanTasks.js';
import { IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL } from './ipc/contracts.js';

function publishExternalFolderScans(change: NativeExternalFolderScansChange) {
  const windows = typeof BrowserWindow?.getAllWindows === 'function' ? BrowserWindow.getAllWindows() : [];
  for (const window of windows) {
    if (window.isDestroyed() || window.webContents.isDestroyed()) continue;
    window.webContents.send(IPC_EXTERNAL_FOLDER_SCANS_CHANGED_EVENT_CHANNEL, change);
  }
}

export const externalFolderScans = createExternalFolderScanTasks({
  loadTargets: () => runDesktopDatabaseWrite('foreground', () => loadRefreshableExternalSearchFolders().map((folder) => ({
    configKey: JSON.stringify([folder.folder_path, folder.excluded_dirs]),
    folderId: folder.id,
    neverIndexed: !folder.indexed_at
  }))),
  publish: publishExternalFolderScans,
  scan: (folderId, options) => import('./database/externalSearchCache.js')
    .then((module) => module.refreshExternalSearchIndexes(folderId, options)),
  submit: ({ priority, run }) => submitDesktopOperation('external-search-refresh', {
    failureLabel: '[external-search] folder scan failed',
    priority,
    run
  })
});
