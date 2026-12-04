import { loadImportManagerSettings } from '../import/importManagerSettings.js';
import { loadLibraryPathSettingsSync } from '../ipc/libraryPaths.js';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { loadPresentExternalDocumentPaths } from './externalDocuments.js';
import type {
  ExternalFolderScanObserver,
  ExternalFolderScanResult,
  ExternalSearchWorkContext,
  ScannedDocument
} from './externalFolderScan.js';
import { scanExternalFolderOffMainThread } from './externalFolderScanWorkerClient.js';
import { openExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { commitExternalDocumentChunks } from './externalSearchCommitChunks.js';
import { applyFolderDocumentChanges } from './externalSearchDocumentChanges.js';
import {
  loadExternalSearchFolders,
  loadRefreshableExternalSearchFolders,
  updateExternalSearchFolderIndexState
} from './externalSearchFolders.js';
import { loadReadwiseExternalSearchFolders } from './readwiseManagedExternalDocuments.js';

export { searchExternalDocuments } from './externalSearchDocumentSearch.js';

type SqliteDatabase = import('better-sqlite3').Database;
interface CachedFolderDocumentRow { absolute_path: string; modified_ms: number; relative_path: string; size_bytes: number }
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

// Files already recorded as deleted are left out, so a refresh never retires them twice.
function readPresentCachedDocuments(db: SqliteDatabase, folderId: string) {
  return db
    .prepare(
      `SELECT absolute_path, modified_ms, relative_path, size_bytes
       FROM external_search_documents
       WHERE folder_id = ? AND is_present = 1`
    )
    .all(folderId) as CachedFolderDocumentRow[];
}

async function planFolderRemovals(
  folderId: string,
  cachedRows: CachedFolderDocumentRow[],
  scanned: ExternalFolderScanResult,
  forceRead: boolean
) {
  const seenAbsolutePaths = new Set(scanned.entries.map((entry) => entry.absolutePath));
  const deletedRows = cachedRows.filter((row) => !seenAbsolutePaths.has(row.absolute_path));
  // A manual rescan also retires library documents the scan cache no longer knows about.
  const libraryPaths = forceRead
    ? await runWithDatabaseConnectionOwner(() => loadPresentExternalDocumentPaths(folderId))
    : [];
  const scannedRelativePaths = new Set(scanned.entries.map((entry) => entry.relativePath));
  // A relocated folder keeps its relative paths, so only paths the scan no longer sees are missing.
  const deletedRelativePaths = [...new Set([...deletedRows.map((row) => row.relative_path), ...libraryPaths])]
    .filter((relativePath) => !scannedRelativePaths.has(relativePath));
  return { deletedAbsolutePaths: deletedRows.map((row) => row.absolute_path), deletedRelativePaths };
}

function createFolderCommitter(db: SqliteDatabase, folder: ExternalSearchFolder, options: ExternalSearchRefreshOptions) {
  const chunkOptions = {
    ...(options.documentChunkSize === undefined ? {} : { documentChunkSize: options.documentChunkSize }),
    ...(options.taskContext === undefined ? {} : { context: options.taskContext })
  };
  return async function commit(changes: {
    deletedAbsolutePaths?: string[];
    deletedRelativePaths?: string[];
    documents?: ScannedDocument[];
    indexedAt: string;
  }) {
    const documents = changes.documents ?? [];
    await runWithDatabaseConnectionOwner(() => assertExternalSearchFolderConfigured(folder));
    await commitExternalDocumentChunks({
      assertFolderConfigured: () => assertExternalSearchFolderConfigured(folder),
      ...chunkOptions,
      deletedRelativePaths: changes.deletedRelativePaths ?? [],
      documents,
      folder,
      indexedAt: changes.indexedAt
    });
    await applyFolderDocumentChanges({
      db,
      deletedAbsolutePaths: changes.deletedAbsolutePaths ?? [],
      documentsToUpsert: documents,
      folder,
      indexedAt: changes.indexedAt,
      ...chunkOptions
    });
  };
}

function countIndexedDocuments(cachedRows: CachedFolderDocumentRow[], scanned: ExternalFolderScanResult) {
  const cached = new Set(cachedRows.map((row) => row.absolute_path));
  const neverIndexed = scanned.failures.filter((failure) => !cached.has(failure.absolutePath));
  return scanned.entries.length - new Set(neverIndexed.map((failure) => failure.absolutePath)).size;
}

function describeScanFailures({ failures }: ExternalFolderScanResult) {
  const first = failures[0];
  return first ? `${failures.length} file(s) could not be read. ${first.relativePath}: ${first.message}` : null;
}

async function syncExternalSearchFolder(
  db: SqliteDatabase,
  folder: ExternalSearchFolder,
  options: ExternalSearchRefreshOptions = {}
) {
  const autoExcludedPaths = await runWithDatabaseConnectionOwner(resolveAutoExcludedPaths);
  const cachedRows = readPresentCachedDocuments(db, folder.id);
  const forceRead = options.forceRead ?? false;
  const indexedAt = new Date().toISOString();
  const commit = createFolderCommitter(db, folder, options);
  const scanned = await scanExternalFolderOffMainThread({
    autoExcludedPaths,
    folder,
    forceRead,
    known: cachedRows.map((row) => ({
      absolutePath: row.absolute_path, modifiedMs: row.modified_ms, sizeBytes: row.size_bytes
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
  // Only a scan that listed the whole folder may decide that something is gone.
  const removals = await planFolderRemovals(folder.id, cachedRows, scanned, forceRead);
  const documentCount = countIndexedDocuments(cachedRows, scanned);
  const lastError = describeScanFailures(scanned);
  if (removals.deletedAbsolutePaths.length + removals.deletedRelativePaths.length > 0
    || documentCount !== folder.document_count || lastError !== folder.last_error) {
    options.observer?.changed();
  }
  await commit({ ...removals, indexedAt });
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

// Refreshes compare a scan against the cache they later write, so two of them must not interleave.
export function refreshExternalSearchIndexes(folderId?: string, options: ExternalSearchRefreshOptions = {}) {
  const run = refreshQueue.then(() => runExternalSearchRefresh(folderId, options));
  refreshQueue = run.catch(() => undefined);
  return run;
}

async function runExternalSearchRefresh(folderId: string | undefined, options: ExternalSearchRefreshOptions) {
  const folders = (await runWithDatabaseConnectionOwner(loadRefreshableExternalSearchFolders)).filter((folder) =>
    !folderId || folder.id === folderId
  );
  const db = await runWithDatabaseConnectionOwner(openExternalSearchCacheDatabase);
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
      const result = await syncExternalSearchFolder(db, folder, options);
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
