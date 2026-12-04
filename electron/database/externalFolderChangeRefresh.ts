import path from 'node:path';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { countPresentExternalDocuments, loadPresentExternalDocumentStatesUnder } from './externalDocuments.js';
import {
  createFolderCommitter,
  describeScanFailures,
  reportExternalScanProgress,
  resolveAutoExcludedPaths,
  type ExternalSearchRefreshOptions
} from './externalFolderRefreshSupport.js';
import type { ExternalFolderChange } from './externalFolderScan.js';
import { scanExternalFolderOffMainThread } from './externalFolderScanWorkerClient.js';
import { updateExternalSearchFolderIndexState, type loadExternalSearchFolders } from './externalSearchFolders.js';

type ExternalSearchFolder = ReturnType<typeof loadExternalSearchFolders>[number];

async function applyChanges(
  folder: ExternalSearchFolder,
  changes: ExternalFolderChange[],
  options: ExternalSearchRefreshOptions
) {
  const autoExcludedPaths = await runWithDatabaseConnectionOwner(resolveAutoExcludedPaths);
  const known = await runWithDatabaseConnectionOwner(() =>
    loadPresentExternalDocumentStatesUnder(folder.id, changes.map((change) => change.relativePath)));
  const indexedAt = new Date().toISOString();
  const commit = createFolderCommitter(folder, options);
  let wrote = false;
  const scanned = await scanExternalFolderOffMainThread({
    autoExcludedPaths,
    changes,
    folder,
    forceRead: false,
    known: known.map((item) => ({
      absolutePath: path.join(folder.folder_path, item.relativePath), modifiedMs: item.modifiedMs, sizeBytes: item.sizeBytes
    }))
  }, {
    batch: (documents) => {
      wrote = true;
      options.observer?.changed();
      return commit({ documents, indexedAt });
    },
    progress: reportExternalScanProgress(options)
  }, options.taskContext?.signal);
  const seen = new Set(scanned.entries.map((entry) => entry.relativePath));
  const stored = await runWithDatabaseConnectionOwner(() =>
    loadPresentExternalDocumentStatesUnder(folder.id, (scanned.scopes ?? []).map((scope) => scope.relativePath)));
  const deletedRelativePaths = stored.map((item) => item.relativePath).filter((item) => !seen.has(item));
  const lastError = describeScanFailures(scanned);
  if (!wrote && deletedRelativePaths.length === 0 && !lastError) return;
  options.observer?.changed();
  await commit({ deletedRelativePaths, indexedAt });
  await runWithDatabaseConnectionOwner(() => updateExternalSearchFolderIndexState({
    documentCount: countPresentExternalDocuments(folder.id),
    folderId: folder.id,
    indexedAt,
    lastError: lastError ?? folder.last_error,
    status: 'ready'
  }));
}

/**
 * Brings the stored documents in line with the reported paths. Returns false when the folder has to be
 * scanned whole instead: it was never indexed, is in error, or the paths could not be checked.
 */
export async function refreshExternalFolderChanges(
  folder: ExternalSearchFolder,
  changes: ExternalFolderChange[],
  options: ExternalSearchRefreshOptions
) {
  if (!folder.indexed_at || folder.status !== 'ready') return false;
  try {
    await applyChanges(folder, changes, options);
    await options.taskContext?.yieldIfNeeded?.();
    return true;
  } catch (error) {
    if (options.taskContext?.signal?.aborted) throw error;
    console.warn('[external-search] changed paths could not be checked, scanning the folder', error);
    return false;
  }
}
