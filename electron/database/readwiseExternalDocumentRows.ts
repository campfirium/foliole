import { isReadwiseExternalFolderId, READWISE_EXTERNAL_FOLDER_PREFIX } from '../../lib/core/database/managedExternalFolderIds.js';
import type { ReadwiseSourceKind } from '../../lib/core/import/importManagerSettings.js';
import { parseReadwiseExternalReference } from '../../lib/core/readwise/readwiseExternalReference.js';

import { openDatabaseConnection } from './connection.js';

export { isReadwiseExternalFolderId, READWISE_EXTERNAL_FOLDER_PREFIX };

export function buildReadwiseExternalFolderId(kind: ReadwiseSourceKind) {
  return `${READWISE_EXTERNAL_FOLDER_PREFIX}-${kind}`;
}

export interface ReadwiseExternalDocumentRow {
  content: string;
  document_id: string;
  extension: 'md' | 'txt';
  file_name: string;
  folder_id: string;
  opening_text: string | null;
  reference_json: string | null;
  reference_kind: string;
  relative_path: string;
  source_modified_at: string;
  title: string;
  updated_at: string;
}

export interface ReadwiseExternalFolderRow {
  document_count: number;
  folder_id: string;
  indexed_at: string | null;
}

export function readRemoteReference(row: Pick<ReadwiseExternalDocumentRow, 'reference_json' | 'reference_kind'>) {
  return row.reference_kind === 'readwise_remote' ? parseReadwiseExternalReference(row.reference_json) : null;
}

export function hasRemoteImportBinding(row: Pick<ReadwiseExternalDocumentRow, 'reference_json' | 'reference_kind'>) {
  const reference = readRemoteReference(row);
  if (!reference) return false;
  return Boolean(openDatabaseConnection().driver.queryOne(
    `SELECT source_fingerprint FROM stored_import_locators
     WHERE remote_connection_ref = ? AND remote_document_id = ? LIMIT 1`,
    [reference.connection_ref, reference.remote_document_id]
  ));
}

const LISTING_COLUMNS = `document_id, folder_id, relative_path, file_name, extension, source_modified_at,
  title, opening_text, reference_kind, reference_json, updated_at`;
// A range over the prefix lets the folder index serve these reads; LIKE cannot use it.
const READWISE_FOLDER_RANGE = `folder_id >= '${READWISE_EXTERNAL_FOLDER_PREFIX}-' AND folder_id < '${READWISE_EXTERNAL_FOLDER_PREFIX}.'`;

export type ReadwiseExternalListingRow = Omit<ReadwiseExternalDocumentRow, 'content'>;

export function readReadwiseExternalListingRows(folderId?: string) {
  return openDatabaseConnection().driver.queryAll<ReadwiseExternalListingRow & Record<string, unknown>>(
    `SELECT ${LISTING_COLUMNS} FROM external_documents
     WHERE is_present = 1 AND ${folderId ? 'folder_id = ?' : READWISE_FOLDER_RANGE}
     ORDER BY relative_path COLLATE NOCASE ASC`,
    folderId ? [folderId] : []
  );
}

export function readReadwiseExternalDocumentRow(filter: { documentId: string } | { folderId: string; relativePath: string }) {
  const byId = 'documentId' in filter;
  return openDatabaseConnection().driver.queryOne<ReadwiseExternalDocumentRow & Record<string, unknown>>(
    `SELECT ${LISTING_COLUMNS}, content FROM external_documents
     WHERE is_present = 1 AND ${byId ? `document_id = ? AND ${READWISE_FOLDER_RANGE}` : 'folder_id = ? AND relative_path = ?'}`,
    byId ? [filter.documentId] : [filter.folderId, filter.relativePath]
  ) ?? null;
}
