import { powerMonitor } from 'electron';

import { runDesktopDatabaseWrite } from './database/desktopDatabaseWriteQueue.js';
import { loadRefreshableExternalSearchFolders } from './database/externalSearchFolders.js';
import { forgetExpiredDesktopExternalFolders } from './database/syncGroupMemberStateReads.js';
import { externalFolderScans } from './externalFolderScanRuntime.js';
import { createExternalFolderWatch } from './externalFolderWatch.js';
import {
  isRemoteExternalFolderRoot,
  readExternalFolderRoot,
  watchExternalFolderRoot
} from './externalFolderWatchRoot.js';
import { createExternalSearchBackgroundSchedule } from './externalSearchBackgroundSchedule.js';

const externalFolderWatch = createExternalFolderWatch({
  isRemoteRoot: isRemoteExternalFolderRoot,
  loadTargets: async () => runDesktopDatabaseWrite('background', loadRefreshableExternalSearchFolders),
  readRoot: readExternalFolderRoot,
  scan: (request) => externalFolderScans.request({ ...request, forceRead: false, manual: false }),
  watch: watchExternalFolderRoot
});

const externalSearchBackgroundSchedule = createExternalSearchBackgroundSchedule({
  forgetExpiredFolders: async () => {
    await runDesktopDatabaseWrite('background', () => { forgetExpiredDesktopExternalFolders(); });
  },
  watch: externalFolderWatch
});

export function startExternalSearchBackgroundRefresh() {
  externalSearchBackgroundSchedule.start();
  powerMonitor.on('resume', externalSearchBackgroundSchedule.systemResumed);
}

/** Stops scans that no longer match their folder, follows the folders anew and checks them again. */
export function notifyExternalSearchFoldersChanged() {
  void externalSearchBackgroundSchedule.foldersChanged()
    .then(() => externalFolderScans.configurationChanged())
    .catch((error) => console.error('[external-search] folder scan failed', error));
}

/** Lets go of folders that are no longer connected here, without scanning the rest. */
export function followExternalSearchFolders() {
  void externalSearchBackgroundSchedule.foldersChanged()
    .catch((error) => console.error('[external-search] folder watch failed', error));
}

export function stopExternalSearchBackgroundRefresh() {
  powerMonitor.removeListener('resume', externalSearchBackgroundSchedule.systemResumed);
  externalSearchBackgroundSchedule.stop();
}

export async function pauseExternalSearchBackgroundRefresh() {
  await externalSearchBackgroundSchedule.pause();
  await externalFolderScans.whenIdle();
}

export function resumeExternalSearchBackgroundRefresh() {
  externalSearchBackgroundSchedule.resume();
}
