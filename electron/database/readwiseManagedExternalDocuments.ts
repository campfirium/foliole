import path from 'node:path';

import { retireExternalDocument } from '../../lib/core/database/externalDocumentRetirement.js';
import { matchesFtsSearchFields, type FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';
import { requestSearchIndexInvalidationProcessing } from '../../lib/core/database/searchIndexInvalidationRuntime.js';
import { normalizeStoredImportLocator } from '../../lib/core/database/storedImportLocatorSchema.js';
import { resolveImportedNodeTitle } from '../../lib/core/import/importedNodeTitle.js';
import type { ReadwiseSourceKind } from '../../lib/core/import/importManagerSettings.js';
import type {
  NativeExternalSearchBrowseEntry,
  NativeExternalSearchFolder,
  NativeExternalSearchPreview
} from '../../lib/platform/nativeStorageContract.js';
import { loadImportManagerSettings } from '../import/importManagerSettings.js';

import { openDatabaseConnection } from './connection.js';
import {
  loadActiveImportedSourceLocatorNodeIds,
  loadImportedNodeIdsForAddresses,
  resolveImportedNodeIdForExternalDocument
} from './externalDocumentImportVisibility.js';
import { loadStoredOriginHits } from './externalSearchMirrorSearch.js';
import type { PlacedExternalHit } from './externalSearchResolvedHits.js';
import { loadOrCreateDesktopHostName } from './hostProfile.js';
import {
  buildReadwiseExternalFolderId,
  hasRemoteImportBinding,
  isReadwiseExternalFolderId,
  readReadwiseExternalDocumentRow,
  readReadwiseExternalListingRows,
  readRemoteReference,
  type ReadwiseExternalDocumentRow,
  type ReadwiseExternalFolderRow,
  type ReadwiseExternalListingRow
} from './readwiseExternalDocumentRows.js';
import { toReadwiseSearchResult } from './readwiseSearchResult.js';

const READWISE_DOCUMENT_KEY_PREFIX = 'readwise-document:';

export function buildReadwiseExternalDocumentId(kind: ReadwiseSourceKind, sourceName: string) {
  return `${buildReadwiseExternalFolderId(kind)}:${sourceName.replace(/\\/g, '/')}`;
}

export { buildReadwiseExternalFolderId, isReadwiseExternalFolderId };

export function hasReadwiseExternalDocument(kind: ReadwiseSourceKind, sourceName: string) {
  const documentId = buildReadwiseExternalDocumentId(kind, sourceName);
  const row = openDatabaseConnection().sqlite
    .prepare('SELECT is_present FROM external_documents WHERE document_id = ?')
    .get(documentId) as { is_present: number } | undefined;
  return row?.is_present === 1;
}

export function hideReadwiseExternalDocument(
  kind: ReadwiseSourceKind,
  sourceName: string,
  updatedAt = new Date().toISOString()
) {
  const documentId = buildReadwiseExternalDocumentId(kind, sourceName);
  const connection = openDatabaseConnection();
  retireExternalDocument(connection.driver, {
    documentId, deletedAt: updatedAt, hostName: loadOrCreateDesktopHostName(updatedAt)
  });
  requestSearchIndexInvalidationProcessing();
}

function createReadwiseFolderPathReader() {
  const { readwiseSources } = loadImportManagerSettings();
  return (folderId: string) => readwiseSources.find(
    (entry) => entry.kind && buildReadwiseExternalFolderId(entry.kind) === folderId
  )?.primaryPath.trim() ?? '';
}

function resolveReadwiseFolderPath(folderId: string) {
  return createReadwiseFolderPathReader()(folderId);
}

function toAbsolutePath(folderPath: string, relativePath: string) {
  return folderPath ? path.join(folderPath, relativePath) : relativePath;
}

function resolveDocumentAbsolutePath(row: ReadwiseExternalListingRow) {
  return toAbsolutePath(resolveReadwiseFolderPath(row.folder_id), row.relative_path);
}

function toBrowseEntry(row: ReadwiseExternalListingRow, importedNodeId: string | null = null): NativeExternalSearchBrowseEntry {
  const title = row.title || resolveImportedNodeTitle({ content: '', sourceName: row.relative_path, titleStrategy: 'heading' });
  const remote = readRemoteReference(row);
  if (remote) {
    return {
      document_id: row.document_id,
      extension: row.extension,
      file_name: row.file_name,
      folder_id: row.folder_id,
      folder_path: 'Readwise',
      imported_node_id: importedNodeId,
      modified_at: row.source_modified_at,
      opening_text: row.opening_text,
      reference: {
        document_id: row.document_id,
        kind: 'readwise_remote',
        reader_url: remote.reader_url,
        source_url: remote.source_url
      },
      relative_path: row.relative_path,
      source_kind: 'external_document',
      title
    };
  }
  const absolutePath = resolveDocumentAbsolutePath(row);
  return {
    absolute_path: absolutePath,
    extension: row.extension,
    file_name: row.file_name,
    folder_id: row.folder_id,
    folder_path: resolveReadwiseFolderPath(row.folder_id),
    imported_node_id: importedNodeId,
    modified_at: row.source_modified_at,
    opening_text: row.opening_text,
    reference: { absolute_path: absolutePath, kind: 'local_path' },
    relative_path: row.relative_path,
    title
  };
}

export function loadReadwiseExternalSearchFolders(): NativeExternalSearchFolder[] {
  const grouped = new Map<string, ReadwiseExternalFolderRow>();
  readReadwiseExternalListingRows().filter((row) => !hasRemoteImportBinding(row)).forEach((row) => {
    const current = grouped.get(row.folder_id);
    grouped.set(row.folder_id, {
      document_count: (current?.document_count ?? 0) + 1,
      folder_id: row.folder_id,
      indexed_at: !current?.indexed_at || current.indexed_at < row.updated_at ? row.updated_at : current.indexed_at
    });
  });
  const rows = [...grouped.values()].sort((left, right) => left.folder_id.localeCompare(right.folder_id));
  return rows.map((row) => {
    const indexedAt = row.indexed_at ?? new Date(0).toISOString();
    return {
      attachment_mode: 'document_relative_first_then_fixed_root',
      attachment_root_path: null,
      created_at: indexedAt,
      document_count: row.document_count,
      excluded_dirs: [],
      folder_path: resolveReadwiseFolderPath(row.folder_id),
      id: row.folder_id,
      indexed_at: row.indexed_at,
      last_error: null,
      source_executable: true,
      source_host_name: loadOrCreateDesktopHostName(),
      source_host_platform: process.platform,
      status: 'ready',
      updated_at: indexedAt
    };
  });
}

export function loadReadwiseExternalSearchBrowseEntries(folderId: string) {
  const importedNodeIdsByLocator = loadActiveImportedSourceLocatorNodeIds();
  return readReadwiseExternalListingRows(folderId)
    .filter((row) => !hasRemoteImportBinding(row))
    .map((row) => {
      if (readRemoteReference(row)) return toBrowseEntry(row);
      const absolutePath = resolveDocumentAbsolutePath(row);
      return toBrowseEntry(row, resolveImportedNodeIdForExternalDocument(absolutePath, importedNodeIdsByLocator));
    });
}

// A key is a document id, a `readwise-document:` reference, or the address of the file inside a Readwise folder.
function findReadwiseDocument(documentKey: string) {
  const documentId = documentKey.startsWith(READWISE_DOCUMENT_KEY_PREFIX)
    ? documentKey.slice(READWISE_DOCUMENT_KEY_PREFIX.length) : documentKey;
  const byId = readReadwiseExternalDocumentRow({ documentId });
  if (byId) return byId;
  for (const source of loadImportManagerSettings().readwiseSources) {
    if (!source.kind) continue;
    const root = source.primaryPath.trim();
    const relativePath = root ? path.relative(root, documentKey) : documentKey;
    if (!relativePath || relativePath.startsWith('..') || path.isAbsolute(relativePath)) continue;
    const row = readReadwiseExternalDocumentRow({
      folderId: buildReadwiseExternalFolderId(source.kind), relativePath: relativePath.replaceAll('\\', '/')
    });
    if (row && !readRemoteReference(row) && resolveDocumentAbsolutePath(row) === documentKey) return row;
  }
  return null;
}

export function loadReadwiseExternalSearchPreview(
  documentKey: string
): NativeExternalSearchPreview | null {
  const row = findReadwiseDocument(documentKey);
  if (!row || hasRemoteImportBinding(row)) {
    return null;
  }
  const remote = readRemoteReference(row);
  if (remote) {
    return {
      content: row.content,
      document_id: row.document_id,
      extension: row.extension,
      file_name: row.file_name,
      folder_id: row.folder_id,
      folder_path: 'Readwise',
      imported_node_id: null,
      modified_at: row.source_modified_at,
      reference: {
        document_id: row.document_id,
        kind: 'readwise_remote',
        reader_url: remote.reader_url,
        source_url: remote.source_url
      },
      relative_path: row.relative_path,
      source_kind: 'external_document'
    };
  }
  const absolutePath = resolveDocumentAbsolutePath(row);
  return {
    absolute_path: absolutePath,
    content: row.content,
    extension: row.extension,
    file_name: row.file_name,
    folder_id: row.folder_id,
    folder_path: resolveReadwiseFolderPath(row.folder_id),
    imported_node_id: resolveImportedNodeIdForExternalDocument(absolutePath),
    modified_at: row.source_modified_at,
    reference: { absolute_path: absolutePath, kind: 'local_path' },
    relative_path: row.relative_path
  };
}

export function searchReadwiseExternalDocuments(
  queryPlan: FtsSearchQueryPlan, candidates: readonly PlacedExternalHit[] = loadStoredOriginHits(queryPlan)
) {
  if (!queryPlan.normalizedQuery) {
    return [];
  }
  const rows = candidates.flatMap(({ facts, hit, origin }) => origin.type === 'readwise'
    ? [{ ...facts, content: hit.content } as ReadwiseExternalDocumentRow] : []);
  if (rows.length === 0) return [];
  const folderPathFor = createReadwiseFolderPathReader();
  const located = rows.map((row) => {
    const remote = readRemoteReference(row);
    const folderPath = folderPathFor(row.folder_id);
    return { absolutePath: remote ? null : toAbsolutePath(folderPath, row.relative_path), folderPath, remote, row };
  });
  const imported = loadImportedNodeIdsForAddresses(located.flatMap((item) => item.absolutePath ?? []));
  return located
    // A file that already became a topic, or a remote document bound to one, is found as that topic.
    .filter((item) => item.absolutePath === null
      ? !hasRemoteImportBinding(item.row)
      : !imported.has(normalizeStoredImportLocator(item.absolutePath)))
    .filter(({ row }) => matchesFtsSearchFields([row.file_name, row.relative_path, row.content], queryPlan))
    .map((item) => toReadwiseSearchResult({
      absolutePath: item.absolutePath ?? `${READWISE_DOCUMENT_KEY_PREFIX}${item.row.document_id}`,
      folderPath: item.folderPath,
      importedNodeId: null,
      plan: queryPlan,
      row: item.row
    }));
}
