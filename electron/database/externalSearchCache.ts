import { loadImportManagerSettings } from '../import/importManagerSettings.js';
import { loadLibraryPathSettingsSync } from '../ipc/libraryPaths.js';

import { runWithDatabaseConnectionOwner } from './connection.js';
import { loadPresentExternalDocumentPaths } from './externalDocuments.js';
import { openExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import {
  type ExternalSearchWorkContext,
  loadScannedDocument,
  scanFolderEntries,
  type ScannedDocument,
  type ScannedDocumentEntry
} from './externalSearchCacheSupport.js';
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
interface CachedFolderDocumentRow { absolute_path: string; is_present: number; modified_ms: number; relative_path: string; size_bytes: number }
type ExternalSearchRefreshOptions = { documentChunkSize?: number; rewriteAll?: boolean; taskContext?: ExternalSearchWorkContext };

function resolveAutoExcludedPaths() {
  const readwiseRootPath = loadImportManagerSettings().readwiseRootPath.trim();
  return [readwiseRootPath, loadLibraryPathSettingsSync().mirror].filter((value) => value.trim().length > 0);
}

function readCachedFolderDocuments(db: SqliteDatabase, folderId: string) {
  return db
    .prepare(
      `SELECT absolute_path, modified_ms, relative_path, size_bytes, is_present
       FROM external_search_documents
       WHERE folder_id = ?`
    )
    .all(folderId) as CachedFolderDocumentRow[];
}

async function planFolderChanges(
  db: SqliteDatabase,
  folderId: string,
  scannedEntries: ScannedDocumentEntry[],
  rewriteAll = false
) {
  const existingRows = readCachedFolderDocuments(db, folderId);
  const existingByAbsolutePath = new Map(existingRows.map((row) => [row.absolute_path, row]));
  const entriesToUpsert = rewriteAll ? scannedEntries : scannedEntries.filter((entry) => {
    const existing = existingByAbsolutePath.get(entry.absolutePath);
    return !existing || existing.is_present !== 1 || existing.modified_ms !== entry.modifiedMs || existing.size_bytes !== entry.sizeBytes;
  });
  const seenAbsolutePaths = new Set(scannedEntries.map((entry) => entry.absolutePath));
  const deletedRows = existingRows.filter((row) => !seenAbsolutePaths.has(row.absolute_path));
  // A manual rescan also retires library documents the scan cache no longer knows about.
  const libraryPaths = rewriteAll
    ? await runWithDatabaseConnectionOwner(() => loadPresentExternalDocumentPaths(folderId))
    : [];
  const scannedRelativePaths = new Set(scannedEntries.map((entry) => entry.relativePath));
  // A relocated folder keeps its relative paths, so only paths the scan no longer sees are missing.
  const deletedRelativePaths = [...new Set([...deletedRows.map((row) => row.relative_path), ...libraryPaths])]
    .filter((relativePath) => !scannedRelativePaths.has(relativePath));
  return { deletedAbsolutePaths: deletedRows.map((row) => row.absolute_path), deletedRelativePaths, entriesToUpsert };
}

async function syncExternalSearchFolder(
  db: SqliteDatabase,
  folder: ReturnType<typeof loadExternalSearchFolders>[number],
  options: ExternalSearchRefreshOptions = {}
) {
  const defaultExcludedNames = new Set(['.git', '.obsidian', '.trash', 'node_modules']);
  const autoExcludedPaths = await runWithDatabaseConnectionOwner(resolveAutoExcludedPaths);
  const scannedEntries: ScannedDocumentEntry[] = [];
  await scanFolderEntries(
    folder,
    folder.folder_path,
    folder.folder_path,
    defaultExcludedNames,
    scannedEntries,
    undefined,
    autoExcludedPaths,
    options.taskContext
  );

  const { deletedAbsolutePaths, deletedRelativePaths, entriesToUpsert } =
    await planFolderChanges(db, folder.id, scannedEntries, options.rewriteAll);
  const documentsToUpsert: ScannedDocument[] = [];
  for (const entry of entriesToUpsert) {
    documentsToUpsert.push(await loadScannedDocument(entry, options.taskContext));
    options.taskContext?.progress?.({
      completed: documentsToUpsert.length,
      message: 'read changed external documents',
      total: entriesToUpsert.length,
      unit: 'document'
    });
    await options.taskContext?.yieldIfNeeded?.();
  }
  await runWithDatabaseConnectionOwner(() => assertExternalSearchFolderConfigured(folder));
  const indexedAt = new Date().toISOString();
  const chunkOptions = {
    ...(options.documentChunkSize === undefined ? {} : { documentChunkSize: options.documentChunkSize }),
    ...(options.taskContext === undefined ? {} : { context: options.taskContext })
  };
  await commitExternalDocumentChunks({
    assertFolderConfigured: () => assertExternalSearchFolderConfigured(folder),
    ...chunkOptions,
    deletedRelativePaths,
    documents: documentsToUpsert,
    folder,
    indexedAt
  });
  await applyFolderDocumentChanges({ db, deletedAbsolutePaths, documentsToUpsert, folder, indexedAt, ...chunkOptions });
  return {
    documentCount: scannedEntries.length,
    indexedAt
  };
}

/** Manual rescan: rewrites every document, through the same short commits as the background refresh. */
export function rebuildExternalSearchIndexes(folderId?: string) {
  return refreshExternalSearchIndexes(folderId, { rewriteAll: true });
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
        lastError: null,
        status: 'ready'
      }));
      await options.taskContext?.yieldIfNeeded?.();
    } catch (error) {
      await runWithDatabaseConnectionOwner(() => updateExternalSearchFolderIndexState({
        documentCount: 0,
        folderId: folder.id,
        indexedAt: null,
        lastError: error instanceof Error ? error.message : 'Unknown indexing error',
        status: 'error'
      }));
    }
  }
  return runWithDatabaseConnectionOwner(() => [...loadExternalSearchFolders(), ...loadReadwiseExternalSearchFolders()]);
}
