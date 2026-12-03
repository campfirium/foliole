import path from 'node:path';

import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import type { ExternalSearchWorkContext, ScannedDocument } from './externalSearchCacheSupport.js';
import { EXTERNAL_SEARCH_DOCUMENT_CHUNK_SIZE, yieldToEventLoop } from './externalSearchCommitChunks.js';

type Statement = import('better-sqlite3').Statement;

interface ExternalSearchUpsertStatements {
  deleteFts: Statement;
  insertFts: Statement;
  readStored: Statement;
  updateTimes: Statement;
  upsertDoc: Statement;
}

interface FolderDocumentChangeArgs {
  db: import('better-sqlite3').Database;
  deletedAbsolutePaths: string[];
  documentChunkSize?: number;
  documentsToUpsert: ScannedDocument[];
  folder: NativeExternalSearchFolder;
  context?: ExternalSearchWorkContext;
  indexedAt: string;
}

async function applyDeletedExternalSearchChunks(args: FolderDocumentChangeArgs & {
  completed: number;
  deleteFts: import('better-sqlite3').Statement;
  markDocMissing: import('better-sqlite3').Statement;
  total: number;
}) {
  const chunkSize = args.documentChunkSize ?? EXTERNAL_SEARCH_DOCUMENT_CHUNK_SIZE;
  let completed = args.completed;
  for (let index = 0; index < args.deletedAbsolutePaths.length; index += chunkSize) {
    const chunk = args.deletedAbsolutePaths.slice(index, index + chunkSize);
    args.db.transaction(() => {
      chunk.forEach((absolutePath) => {
        args.markDocMissing.run(absolutePath);
        args.deleteFts.run(absolutePath);
      });
    })();
    completed += chunk.length;
    args.context?.progress?.({ completed, message: 'wrote external search delete chunk', total: args.total, unit: 'document' });
    await (args.context?.yieldIfNeeded ?? yieldToEventLoop)();
  }
  return completed;
}

interface StoredCacheDocument {
  content: string;
  extension: string;
  file_name: string;
  folder_id: string;
  folder_path: string;
  is_present: number;
  modified_ms: number;
  relative_path: string;
  size_bytes: number;
}

function holdsSameDocument(stored: StoredCacheDocument, folder: NativeExternalSearchFolder, document: ScannedDocument) {
  return stored.is_present === 1 && stored.folder_id === folder.id && stored.folder_path === folder.folder_path
    && stored.relative_path === document.relativePath && stored.file_name === document.fileName
    && stored.extension === document.extension && stored.content === document.content;
}

function writeExternalSearchDocument(args: FolderDocumentChangeArgs & ExternalSearchUpsertStatements & {
  document: ScannedDocument;
}) {
  const { document, folder } = args;
  const stored = args.readStored.get(document.absolutePath) as StoredCacheDocument | undefined;
  if (stored && holdsSameDocument(stored, folder, document)) {
    // Only the file times moved: the full-text entry stays as it is.
    if (stored.modified_ms === document.modifiedMs && stored.size_bytes === document.sizeBytes) return;
    args.updateTimes.run(document.modifiedAt, document.modifiedMs, document.sizeBytes, args.indexedAt, document.absolutePath);
    return;
  }
  // A path with no stored row has no full-text entry; looking for one would scan the whole index.
  if (stored) args.deleteFts.run(document.absolutePath);
  args.upsertDoc.run(
    document.absolutePath,
    folder.id,
    folder.folder_path,
    document.relativePath,
    document.fileName,
    document.extension,
    document.sizeBytes,
    document.modifiedAt,
    document.modifiedMs,
    args.indexedAt,
    1,
    document.content
  );
  args.insertFts.run(
    path.basename(document.fileName, path.extname(document.fileName)).trim() || document.fileName,
    document.fileName,
    document.relativePath,
    document.content,
    document.absolutePath,
    folder.id,
    folder.folder_path,
    document.modifiedAt
  );
}

async function applyUpsertExternalSearchChunks(args: FolderDocumentChangeArgs & ExternalSearchUpsertStatements & {
  completed: number;
  total: number;
}) {
  const chunkSize = args.documentChunkSize ?? EXTERNAL_SEARCH_DOCUMENT_CHUNK_SIZE;
  let completed = args.completed;
  for (let index = 0; index < args.documentsToUpsert.length; index += chunkSize) {
    const chunk = args.documentsToUpsert.slice(index, index + chunkSize);
    args.db.transaction(() => {
      chunk.forEach((document) => writeExternalSearchDocument({ ...args, document }));
    })();
    completed += chunk.length;
    args.context?.progress?.({ completed, message: 'wrote external search upsert chunk', total: args.total, unit: 'document' });
    await (args.context?.yieldIfNeeded ?? yieldToEventLoop)();
  }
  return completed;
}

export async function applyFolderDocumentChanges(args: FolderDocumentChangeArgs) {
  const deleteFts = args.db.prepare('DELETE FROM external_search_fts WHERE absolute_path = ?');
  const markDocMissing = args.db.prepare('UPDATE external_search_documents SET is_present = 0 WHERE absolute_path = ?');
  const readStored = args.db.prepare(`SELECT folder_id, folder_path, relative_path, file_name, extension, size_bytes,
    modified_ms, is_present, content FROM external_search_documents WHERE absolute_path = ?`);
  const updateTimes = args.db.prepare(`UPDATE external_search_documents
    SET modified_at = ?, modified_ms = ?, size_bytes = ?, indexed_at = ? WHERE absolute_path = ?`);
  const upsertDoc = args.db.prepare(`INSERT OR REPLACE INTO external_search_documents (
    absolute_path, folder_id, folder_path, relative_path, file_name, extension, size_bytes, modified_at, modified_ms, indexed_at, is_present, content
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const insertFts = args.db.prepare(`INSERT INTO external_search_fts (
    title, file_name, relative_path, content, absolute_path, folder_id, folder_path, modified_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const total = args.deletedAbsolutePaths.length + args.documentsToUpsert.length;
  const completed = await applyDeletedExternalSearchChunks({ ...args, completed: 0, deleteFts, markDocMissing, total });
  await applyUpsertExternalSearchChunks({ ...args, completed, deleteFts, insertFts, readStored, total, updateTimes, upsertDoc });
}
