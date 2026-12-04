import path from 'node:path';

import { loadImportManagerSettings } from '../import/importManagerSettings.js';
import { loadLibraryPathSettingsSync } from '../ipc/libraryPaths.js';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { loadPresentExternalDocumentStates } from './externalDocuments.js';
import type {
  ExternalFolderScanObserver,
  ExternalFolderScanResult,
  ExternalSearchWorkContext,
  ScannedDocument
} from './externalFolderScan.js';
import { scanExternalFolderOffMainThread } from './externalFolderScanWorkerClient.js';
import { commitExternalDocumentChunks } from './externalSearchCommitChunks.js';
import {
  loadExternalSearchFolders,
  loadRefreshableExternalSearchFolders,
  updateExternalSearchFolderIndexState
} from './externalSearchFolders.js';
import { loadReadwiseExternalSearchFolders } from './readwiseManagedExternalDocuments.js';

export { searchExternalDocuments } from './externalSearchDocumentSearch.js';

type KnownDocument = ReturnType<typeof loadPresentExternalDocumentStates>[number];
type ExternalSearchRefreshOptions = {
  documentChunkSize?: number;
  forceRead?: boolean;
  observer?: ExternalFolderScanObserver;
  scanBatchDocumentLimit?: number;
  taskContext?: ExternalSearchWorkContext;
};
type ExternalSearchFolder = ReturnType<typeof loadExternalSearchFolders>[number];

function resolveAutoExcludedPaths() {
  const readwiseRootPath = loadImportManagerSettings().readwiseRootPath.trim();
  return [readwiseRootPath, loadLibraryPathSettingsSync().mirror].filter((value) => value.trim().length > 0);
}

// Only a scan that listed the whole folder may decide that something is gone. A relocated folder keeps
// its relative paths, so only paths the scan no longer sees are missing.
function planFolderRemovals(known: KnownDocument[], scanned: ExternalFolderScanResult) {
  const seen = new Set(scanned.entries.map((entry) => entry.relativePath));
  return known.map((item) => item.relativePath).filter((relativePath) => !seen.has(relativePath));
}

function createFolderCommitter(folder: ExternalSearchFolder, options: ExternalSearchRefreshOptions) {
  const chunkOptions = {
    ...(options.documentChunkSize === undefined ? {} : { documentChunkSize: options.documentChunkSize }),
    ...(options.taskContext === undefined ? {} : { context: options.taskContext })
  };
  return async function commit(changes: {
    deletedRelativePaths?: string[];
    documents?: ScannedDocument[];
    indexedAt: string;
  }) {
    await runWithDatabaseConnectionOwner(() => assertExternalSearchFolderConfigured(folder));
    await commitExternalDocumentChunks({
      assertFolderConfigured: () => assertExternalSearchFolderConfigured(folder),
      ...chunkOptions,
      deletedRelativePaths: changes.deletedRelativePaths ?? [],
      documents: changes.documents ?? [],
      folder,
      indexedAt: changes.indexedAt
    });
  };
}

function countIndexedDocuments(known: KnownDocument[], scanned: ExternalFolderScanResult) {
  const stored = new Set(known.map((item) => item.relativePath));
  const neverIndexed = scanned.failures.filter((failure) => !stored.has(failure.relativePath));
  return scanned.entries.length - new Set(neverIndexed.map((failure) => failure.relativePath)).size;
}

function describeScanFailures({ failures }: ExternalFolderScanResult) {
  const first = failures[0];
  return first ? `${failures.length} file(s) could not be read. ${first.relativePath}: ${first.message}` : null;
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
    progress: (report) => {
      options.observer?.progress(report);
      const { stage, ...progress } = report;
      options.taskContext?.progress?.({
        ...progress,
        message: stage === 'traverse' ? 'scanned external documents' : 'read changed external documents',
        unit: 'document'
      });
    }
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

function assertExternalSearchFolderConfigured(folder: ReturnType<typeof loadExternalSearchFolders>[number]) {
  if (!loadRefreshableExternalSearchFolders().some((current) =>
    current.id === folder.id && current.folder_path === folder.folder_path)) {
    throw new Error('source_configuration_changed');
  }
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
