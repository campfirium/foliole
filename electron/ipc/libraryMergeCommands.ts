import { existsSync } from 'node:fs';
import path from 'node:path';

import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';

import { COMPANION_FOLDER_BACKUP_FILES } from '../../lib/platform/companionFolderBackupContract.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import type { NativeLibraryMergeResult, NativeLibraryMergeSource } from '../../lib/platform/nativeLibraryMergeContract.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { refreshDesktopDailyFlowMembership } from '../database/dailyFlow.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';
import { mergeDesktopLibrary } from '../import/desktopLibraryMerge.js';
import { captureLibraryMergeTarget, type LibraryMergeTarget, withLibraryMergeTarget } from '../import/desktopLibraryMergeAttachments.js';

import { asNullableString, asString } from './commandParsers.js';
import { notifyWorkspaceContentChanged } from './workspaceContentChangedEvents.js';

async function showOpenDialog(window: BrowserWindow | null, options: OpenDialogOptions) {
  const selection = window ? await dialog.showOpenDialog(window, options) : await dialog.showOpenDialog(options);
  return selection.canceled ? null : selection.filePaths[0] ?? null;
}

/**
 * A desktop library keeps its database in `Data` and its backups in `Backups`, both next to its `Assets` folder; a
 * phone backup folder keeps `Attachments` next to `Foliole.sqlite`, and a phone backup zip carries its own.
 */
export function guessLibraryMergeAttachments(sourcePath: string) {
  if (/\.zip$/i.test(sourcePath)) return null;
  const candidate = path.basename(sourcePath) === COMPANION_FOLDER_BACKUP_FILES.databaseFileName
    ? path.join(path.dirname(sourcePath), 'Attachments')
    : path.join(path.dirname(path.dirname(sourcePath)), 'Assets');
  return existsSync(candidate) ? candidate : null;
}

async function pickSource(window: BrowserWindow | null): Promise<NativeLibraryMergeSource | null> {
  const sourcePath = await showOpenDialog(window, {
    filters: [{ extensions: ['db', 'gz', 'sqlite', 'zip'], name: 'Foliole library' }],
    properties: ['openFile']
  });
  return sourcePath ? { sourcePath, attachmentsDirectory: guessLibraryMergeAttachments(sourcePath) } : null;
}

/**
 * Adds what the merge made due to the target's already built Flow of today. The merged facts stay committed when this
 * fails, and it runs even when nothing new arrived, so merging the same source again repairs a missed refresh.
 */
async function refreshLibraryMergeFlow(target: LibraryMergeTarget) {
  try {
    return await withLibraryMergeTarget(target, () => refreshDesktopDailyFlowMembership(
      createBetterSqliteDbPort(target.connection.sqlite, { transactionMode: 'deferred' })));
  } catch (error) {
    appendMainProcessDiagnosticLog('library_merge_flow_refresh_failed', { error });
    return false;
  }
}

async function runMerge(args: Record<string, unknown>): Promise<NativeLibraryMergeResult> {
  const target = await runWithDatabaseConnectionOwner(captureLibraryMergeTarget);
  const { alternativesChanged, ...result } = await mergeDesktopLibrary({
    sourcePath: asString(args.sourcePath, 'sourcePath'),
    attachmentsDirectory: asNullableString(args.attachmentsDirectory, 'attachmentsDirectory'),
    folderTitle: asString(args.folderTitle, 'folderTitle'),
    target
  });
  const flowChanged = await refreshLibraryMergeFlow(target);
  if (result.added || alternativesChanged || result.reviewsAdded || result.attachmentsCopied || flowChanged) {
    notifyWorkspaceContentChanged(null);
  }
  return result;
}

export function handleLibraryMergeCommand(command: string, args: Record<string, unknown>, window: BrowserWindow | null) {
  if (command === NATIVE_COMMANDS.pickLibraryMergeSource) return pickSource(window);
  if (command === NATIVE_COMMANDS.pickLibraryMergeAttachments) {
    const defaultPath = asNullableString(args.defaultPath ?? null, 'defaultPath');
    return showOpenDialog(window, { properties: ['openDirectory'], ...(defaultPath ? { defaultPath } : {}) });
  }
  if (command === NATIVE_COMMANDS.mergeLibrary) return runMerge(args);
  return undefined;
}
