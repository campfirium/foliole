import { hashTextBody } from '../../lib/core/database/contentBodyBlobs.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { upsertExternalResourceSyncState } from '../../lib/core/database/externalResourceSyncState.js';
import { requestSearchIndexInvalidationProcessing } from '../../lib/core/database/searchIndexInvalidationRuntime.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { buildCanonicalExternalDocumentPayload } from '../../lib/core/sync/canonicalExternalResourcePayload.js';
import { buildCanonicalSyncTombstone } from '../../lib/core/sync/canonicalSyncTombstone.js';
import type { NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import { openDatabaseConnection } from './connection.js';
import { deriveExternalDocumentFields } from './externalFolderScan.js';
import type { ScannedDocument } from './externalSearchCacheSupport.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';

export interface MissingExternalDocument {
  relativePath: string;
}

function toDocumentId(folderId: string, relativePath: string) {
  return `${folderId}:${relativePath}`;
}

function toExternalDocumentPayload(folder: NativeExternalSearchFolder, document: ScannedDocument, indexedAt: string) {
  const derived = document.derived ?? deriveExternalDocumentFields(document.relativePath, document.content);
  return {
    content: document.content,
    content_hash: derived.contentHash,
    extension: document.extension,
    file_name: document.fileName,
    folder_id: folder.id,
    indexed_at: indexedAt,
    opening_text: derived.openingText,
    reference_json: null,
    reference_kind: 'local_path',
    relative_path: document.relativePath,
    source_modified_at: document.modifiedAt,
    source_modified_ms: document.modifiedMs,
    source_size_bytes: document.sizeBytes,
    title: derived.title
  };
}

function recordExternalDocumentSync(driver: DatabaseDriver, args: {
  contentHash: string;
  hostName: string;
  documentId: string;
  updatedAt: string;
}) {
  upsertExternalResourceSyncState(driver, {
    objectType: 'external_document',
    objectId: args.documentId,
    contentHash: args.contentHash,
    lastModifiedByHostName: args.hostName,
    updatedAt: args.updatedAt,
    syncDirty: true
  });
}

type ExternalDocumentPayload = ReturnType<typeof toExternalDocumentPayload>;

/** Records new file times for a stored document whose content did not change; false when it did. */
function keepUnchangedDocument(
  driver: DatabaseDriver,
  documentId: string,
  payload: ExternalDocumentPayload,
  bodyBlobHash: string
) {
  const stored = driver.queryOne<Record<string, unknown>>(
    `SELECT is_present, file_name, extension, content_hash, body_blob_hash, title, opening_text, reference_kind,
       reference_json, source_size_bytes, source_modified_ms FROM external_documents WHERE document_id = ?`,
    [documentId]
  );
  if (!stored || stored.is_present !== 1 || stored.body_blob_hash !== bodyBlobHash) return false;
  const same = (['file_name', 'extension', 'content_hash', 'title', 'opening_text', 'reference_kind', 'reference_json'] as const)
    .every((column) => stored[column] === payload[column]);
  if (!same) return false;
  if (stored.source_modified_ms === payload.source_modified_ms && stored.source_size_bytes === payload.source_size_bytes) return true;
  driver.execute(
    `UPDATE external_documents SET source_size_bytes = ?, source_modified_at = ?, source_modified_ms = ?, indexed_at = ?
     WHERE document_id = ?`,
    [payload.source_size_bytes, payload.source_modified_at, payload.source_modified_ms, payload.indexed_at, documentId]
  );
  return true;
}

function tombstoneExternalDocument(
  driver: DatabaseDriver,
  documentId: string,
  hostName: string,
  deletedAt: string
) {
  const stored = driver.queryOne<{ is_present: number }>(
    'SELECT is_present FROM external_documents WHERE document_id = ?', [documentId]
  );
  const contentHash = computeSyncContentHash('external_document', buildCanonicalSyncTombstone(documentId));
  if (stored?.is_present !== 0) driver.execute(
    `UPDATE external_documents
     SET is_present = 0, missing_at = ?, updated_at = ?
     WHERE document_id = ?`,
    [deletedAt, deletedAt, documentId]
  );
  upsertExternalResourceSyncState(driver, {
    objectType: 'external_document',
    objectId: documentId,
    contentHash,
    deletedAt,
    lastModifiedByHostName: hostName,
    updatedAt: deletedAt,
    syncDirty: true
  });
}

export function upsertExternalDocuments(folder: NativeExternalSearchFolder, documents: ScannedDocument[], indexedAt: string) {
  const hostName = loadOrCreateDesktopHostName(indexedAt);
  openDatabaseConnection().driver.transaction((driver) => {
    for (const document of documents) {
      upsertExternalDocument(driver, folder, document, indexedAt, hostName);
    }
  });
  requestSearchIndexInvalidationProcessing();
}

function upsertExternalDocument(
  driver: DatabaseDriver,
  folder: NativeExternalSearchFolder,
  document: ScannedDocument,
  indexedAt: string,
  hostName: string
) {
  const payload = toExternalDocumentPayload(folder, document, indexedAt);
  const documentId = toDocumentId(folder.id, document.relativePath);
  const bodyBlobHash = hashTextBody(payload.content);
  const syncContentHash = computeSyncContentHash('external_document', buildCanonicalExternalDocumentPayload({
    body_blob_hash: bodyBlobHash, content_hash: payload.content_hash, document_id: documentId,
    extension: payload.extension, file_name: payload.file_name, folder_id: payload.folder_id,
    reference_json: payload.reference_json, reference_kind: payload.reference_kind,
    relative_path: payload.relative_path, title: payload.title
  }));
  if (!keepUnchangedDocument(driver, documentId, payload, bodyBlobHash)) driver.execute(
    `INSERT INTO external_documents (
         document_id, folder_id, relative_path, file_name, extension, source_size_bytes,
         source_modified_at, source_modified_ms, content_hash, title, opening_text,
         body_blob_hash, content, reference_kind, reference_json, indexed_at, is_present, missing_at, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?)
       ON CONFLICT(document_id) DO UPDATE SET
         relative_path = excluded.relative_path,
         file_name = excluded.file_name,
         extension = excluded.extension,
         source_size_bytes = excluded.source_size_bytes,
         source_modified_at = excluded.source_modified_at,
         source_modified_ms = excluded.source_modified_ms,
         content_hash = excluded.content_hash,
         title = excluded.title,
         opening_text = excluded.opening_text,
         body_blob_hash = excluded.body_blob_hash,
         content = excluded.content,
         reference_kind = excluded.reference_kind,
         reference_json = excluded.reference_json,
         indexed_at = excluded.indexed_at,
         is_present = 1,
         missing_at = NULL,
         updated_at = excluded.updated_at`,
    [documentId, payload.folder_id, payload.relative_path, payload.file_name, payload.extension,
      payload.source_size_bytes, payload.source_modified_at, payload.source_modified_ms, payload.content_hash,
      payload.title, payload.opening_text, bodyBlobHash, payload.content, payload.reference_kind,
      payload.reference_json, payload.indexed_at, indexedAt, indexedAt]
  );
  recordExternalDocumentSync(driver, { contentHash: syncContentHash, hostName, documentId, updatedAt: indexedAt });
}

/** What a scan compares files against; documents already recorded as deleted are left out. */
export function loadPresentExternalDocumentStates(folderId: string) {
  return openDatabaseConnection().driver.queryAll<{
    relative_path: string; source_modified_ms: number; source_size_bytes: number;
  }>(
    `SELECT relative_path, source_modified_ms, source_size_bytes FROM external_documents
     WHERE folder_id = ? AND is_present = 1`,
    [folderId]
  ).map((row) => ({ modifiedMs: row.source_modified_ms, relativePath: row.relative_path, sizeBytes: row.source_size_bytes }));
}

/** The stored documents at or under the given paths, found through the folder path index. */
export function loadPresentExternalDocumentStatesUnder(folderId: string, relativePaths: string[]) {
  const found = new Map<string, ReturnType<typeof loadPresentExternalDocumentStates>[number]>();
  for (const relativePath of relativePaths) {
    // '0' is the character after '/', so the range holds exactly the paths below this one.
    openDatabaseConnection().driver.queryAll<{
      relative_path: string; source_modified_ms: number; source_size_bytes: number;
    }>(
      `SELECT relative_path, source_modified_ms, source_size_bytes FROM external_documents
       WHERE folder_id = ? AND relative_path = ? AND is_present = 1
       UNION ALL
       SELECT relative_path, source_modified_ms, source_size_bytes FROM external_documents
       WHERE folder_id = ? AND relative_path >= ? AND relative_path < ? AND is_present = 1`,
      [folderId, relativePath, folderId, `${relativePath}/`, `${relativePath}0`]
    ).forEach((row) => found.set(row.relative_path, {
      modifiedMs: row.source_modified_ms, relativePath: row.relative_path, sizeBytes: row.source_size_bytes
    }));
  }
  return [...found.values()];
}

export function countPresentExternalDocuments(folderId: string) {
  return openDatabaseConnection().driver.queryOne<{ total: number }>(
    'SELECT COUNT(*) AS total FROM external_documents WHERE folder_id = ? AND is_present = 1', [folderId]
  )?.total ?? 0;
}

export function markExternalDocumentsMissing(missing: MissingExternalDocument[], folderId: string, missingAt: string) {
  const hostName = loadOrCreateDesktopHostName(missingAt);
  openDatabaseConnection().driver.transaction((driver) => {
    for (const document of missing) {
      tombstoneExternalDocument(driver, toDocumentId(folderId, document.relativePath), hostName, missingAt);
    }
  });
  requestSearchIndexInvalidationProcessing();
}
