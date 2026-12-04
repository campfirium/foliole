import path from 'node:path';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { loadPresentExternalDocumentStates } from './externalDocuments.js';
import { refreshExternalFolderChanges } from './externalFolderChangeRefresh.js';
import {
  createFolderCommitter,
  describeScanFailures,
  reportExternalScanProgress,
  resolveAutoExcludedPaths,
  type ExternalSearchRefreshOptions
} from './externalFolderRefreshSupport.js';
import type { ExternalFolderScanResult } from './externalFolderScan.js';
import { scanExternalFolderOffMainThread } from './externalFolderScanWorkerClient.js';
import {
  loadExternalSearchFolders,
  loadRefreshableExternalSearchFolders,
  updateExternalSearchFolderIndexState
} from './externalSearchFolders.js';
import { loadReadwiseExternalSearchFolders } from './readwiseManagedExternalDocuments.js';

export { searchExternalDocuments } from './externalSearchDocumentSearch.js';

export type { ExternalSearchRefreshOptions };
type ExternalSearchFolder = ReturnType<typeof loadExternalSearchFolders>[number];
type KnownDocument = ReturnType<typeof loadPresentExternalDocumentStates>[number];

// Only a scan that listed the whole folder may decide that something is gone. A relocated folder keeps
// its relative paths, so only paths the scan no longer sees are missing.
function planFolderRemovals(known: KnownDocument[], scanned: ExternalFolderScanResult) {
  const seen = new Set(scanned.entries.map((entry) => entry.relativePath));
  return known.map((item) => item.relativePath).filter((relativePath) => !seen.has(relativePath));
}

function countIndexedDocuments(known: KnownDocument[], scanned: ExternalFolderScanResult) {
  const stored = new Set(known.map((item) => item.relativePath));
  const neverIndexed = scanned.failures.filter((failure) => !stored.has(failure.relativePath));
  return scanned.entries.length - new Set(neverIndexed.map((failure) => failure.relativePath)).size;
}

async function syncExternalSearchFolder(
  folder: ExternalSearchFolder,
  options: ExternalSearchRefreshOptions = {}
) {
  const autoExcludedPaths = await runWithDatabaseConnectionOwner(resolveAutoExcludedPaths);
  const known = await runWithDatabaseConnectionOwner(() => loadPresentExternalDocumentStates(folder.id));
  const forceRead = options.forceRead ?? false;
  const indexedAt = new Date().toISOString();
  const commit = createFolderCommitter(folder, options);
  const scanned = await scanExternalFolderOffMainThread({
    autoExcludedPaths,
    folder,
    forceRead,
    known: known.map((item) => ({
      absolutePath: path.join(folder.folder_path, item.relativePath), modifiedMs: item.modifiedMs, sizeBytes: item.sizeBytes
    })),
    ...(options.scanBatchDocumentLimit === undefined ? {} : { batchDocumentLimit: options.scanBatchDocumentLimit })
  }, {
    batch: (documents) => {
      if (documents.length > 0) options.observer?.changed();
      return commit({ documents, indexedAt });
    },
    progress: reportExternalScanProgress(options)
  }, options.taskContext?.signal);
  const deletedRelativePaths = planFolderRemovals(known, scanned);
  const documentCount = countIndexedDocuments(known, scanned);
  const lastError = describeScanFailures(scanned);
  if (deletedRelativePaths.length > 0 || documentCount !== folder.document_count || lastError !== folder.last_error) {
    options.observer?.changed();
  }
  await commit({ deletedRelativePaths, indexedAt });
  return { documentCount, indexedAt, lastError };
}

/** Manual rescan: rereads every file and writes whatever differs from the stored copy. */
export function rebuildExternalSearchIndexes(folderId?: string) {
  return refreshExternalSearchIndexes(folderId, { forceRead: true });
}

let refreshQueue: Promise<unknown> = Promise.resolve();

// Refreshes compare a scan against the documents they later write, so two of them must not interleave.
export function refreshExternalSearchIndexes(folderId?: string, options: ExternalSearchRefreshOptions = {}) {
  const run = refreshQueue.then(() => runExternalSearchRefresh(folderId, options));
  refreshQueue = run.catch(() => undefined);
  return run;
}

async function runExternalSearchRefresh(folderId: string | undefined, options: ExternalSearchRefreshOptions) {
  const folders = (await runWithDatabaseConnectionOwner(loadRefreshableExternalSearchFolders)).filter((folder) =>
    !folderId || folder.id === folderId
  );
  for (const folder of folders) {
    if (options.taskContext?.signal?.aborted) {
      throw new DOMException('AbortError', 'AbortError');
    }
    if (options.changes && await refreshExternalFolderChanges(folder, options.changes, options)) continue;
    await runWithDatabaseConnectionOwner(() => updateExternalSearchFolderIndexState({
      documentCount: folder.document_count,
      folderId: folder.id,
      indexedAt: folder.indexed_at,
      lastError: null,
      status: 'indexing'
    }));
    try {
      options.taskContext?.progress?.({ message: `refreshing ${folder.folder_path}`, unit: 'folder' });
      const result = await syncExternalSearchFolder(folder, options);
      await runWithDatabaseConnectionOwner(() => updateExternalSearchFolderIndexState({
        documentCount: result.documentCount,
        folderId: folder.id,
        indexedAt: result.indexedAt,
        lastError: result.lastError,
        status: 'ready'
      }));
      await options.taskContext?.yieldIfNeeded?.();
    } catch (error) {
      const cancelled = options.taskContext?.signal?.aborted ?? false;
      // A failed or cancelled scan leaves the folder's documents as they were, so its counts stay too.
      await runWithDatabaseConnectionOwner(() => updateExternalSearchFolderIndexState({
        documentCount: folder.document_count,
        folderId: folder.id,
        indexedAt: folder.indexed_at,
        lastError: cancelled ? folder.last_error : error instanceof Error ? error.message : 'Unknown indexing error',
        status: cancelled ? (folder.status === 'indexing' ? 'idle' : folder.status) : 'error'
      }));
      if (cancelled) throw error;
      if (folder.status !== 'error') options.observer?.changed();
    }
  }
  return runWithDatabaseConnectionOwner(() => [...loadExternalSearchFolders(), ...loadReadwiseExternalSearchFolders()]);
}
