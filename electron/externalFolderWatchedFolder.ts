import path from 'node:path';

import type { NativeExternalSearchFolder } from '../lib/platform/nativeStorageContract.js';

import type { ExternalFolderChange } from './database/externalFolderScan.js';
import { DEFAULT_EXCLUDED_NAMES } from './database/externalFolderTraversal.js';
import { shouldSkipExternalSearchDirectory } from './database/externalSearchPathExclusions.js';
import { mergeExternalFolderChanges } from './externalFolderChangeSet.js';
import type { ExternalFolderWatchHandle } from './externalFolderWatchRoot.js';

/** Writes arrive in bursts; the folder is looked at once they settle, and at the latest after the longer wait. */
const SETTLE_MS = 1500;
const LONGEST_WAIT_MS = 15_000;

export type ExternalFolderWatchTarget = Pick<NativeExternalSearchFolder, 'excluded_dirs' | 'folder_path' | 'id'>;

/** `remote` and `unwatched` folders cannot rely on being told about every change. */
export type WatchedFolderState = 'absent' | 'remote' | 'unwatched' | 'watched';

export interface WatchedFolder {
  checking: boolean;
  handle: ExternalFolderWatchHandle | null;
  identity: string | null;
  key: string;
  lostAt: number | null;
  /** Reported paths not yet looked at; null when the whole folder has to be scanned. */
  pending: ExternalFolderChange[] | null;
  rescanAt: number;
  settleTimer: ReturnType<typeof setTimeout> | null;
  state: WatchedFolderState;
  target: ExternalFolderWatchTarget;
  /** This folder's disk work, one step after another; a drive that does not answer delays only itself. */
  turn: Promise<unknown>;
  waitTimer: ReturnType<typeof setTimeout> | null;
}

export const toWatchTargetKey = (target: ExternalFolderWatchTarget) =>
  JSON.stringify([target.folder_path, target.excluded_dirs]);

export function createWatchedFolder(target: ExternalFolderWatchTarget): WatchedFolder {
  return {
    checking: false, handle: null, identity: null, key: toWatchTargetKey(target), lostAt: null, pending: [], rescanAt: 0,
    settleTimer: null, state: 'absent', target, turn: Promise.resolve(), waitTimer: null
  };
}

function clearFlushTimers(folder: WatchedFolder) {
  if (folder.settleTimer) clearTimeout(folder.settleTimer);
  if (folder.waitTimer) clearTimeout(folder.waitTimer);
  folder.settleTimer = null;
  folder.waitTimer = null;
}

export function closeWatchedFolder(folder: WatchedFolder) {
  clearFlushTimers(folder);
  folder.pending = [];
  folder.handle?.close();
  folder.handle = null;
}

/** Drops reports that cannot change a stored document, so they do not start a scan. */
function isIrrelevantReport(target: ExternalFolderWatchTarget, renamed: boolean, relativePath: string) {
  const segments = relativePath.split('/');
  const name = segments[segments.length - 1] ?? '';
  if (name === '.DS_Store') return true;
  // A write to anything but a document changes nothing; directory writes report their children too.
  if (!renamed && !/\.(?:md|txt)$/iu.test(name)) return true;
  const parent = segments.slice(0, -1).join('/');
  return shouldSkipExternalSearchDirectory({
    autoExcludedPaths: [],
    currentPath: path.join(target.folder_path, parent),
    defaultExcludedNames: DEFAULT_EXCLUDED_NAMES,
    folder: target as NativeExternalSearchFolder,
    relativeDirectoryPath: parent
  });
}

/** Keeps a reported path and calls `flush` once the reports settle. */
export function collectWatchReport(
  folder: WatchedFolder,
  report: { relativePath: string | null; renamed: boolean },
  flush: (changes: ExternalFolderChange[] | null) => void
) {
  const { relativePath, renamed } = report;
  if (relativePath === null) folder.pending = null;
  else {
    if (isIrrelevantReport(folder.target, renamed, relativePath)) return;
    folder.pending &&= mergeExternalFolderChanges(folder.pending, [{ relativePath, renamed }]);
  }
  if (folder.settleTimer) clearTimeout(folder.settleTimer);
  const flushNow = () => {
    const changes = folder.pending;
    clearFlushTimers(folder);
    folder.pending = [];
    flush(changes);
  };
  folder.settleTimer = setTimeout(flushNow, SETTLE_MS);
  folder.waitTimer ??= setTimeout(flushNow, LONGEST_WAIT_MS);
}
