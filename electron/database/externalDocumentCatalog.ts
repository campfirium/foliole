import path from 'node:path';

import { EXTERNAL_DOCUMENT_PATH_INDEX, EXTERNAL_DOCUMENT_RESOLVE_INDEX } from '../../lib/core/database/externalDocumentReadIndexes.js';
import { isReadwiseExternalFolderId } from '../../lib/core/database/managedExternalFolderIds.js';
import { parseReadwiseExternalReference } from '../../lib/core/readwise/readwiseExternalReference.js';

import { openDatabaseConnection } from './connection.js';
import { createDesktopSourceAddressResolver, loadDesktopSourcesByType } from './desktopSources.js';
import { loadExternalSearchFolders } from './externalSearchFolders.js';

/** What lists and results show about a stored external document; none of it requires reading the body. */
export interface ExternalDocumentFacts extends Record<string, unknown> {
  document_id: string;
  extension: 'md' | 'txt';
  file_name: string;
  folder_id: string;
  opening_text: string | null;
  reference_json: string | null;
  reference_kind: string;
  relative_path: string;
  source_modified_at: string;
  source_size_bytes: number;
  title: string;
  updated_at: string;
}

const FACT_COLUMNS = `d.document_id, d.folder_id, d.relative_path, d.file_name, d.extension, d.source_size_bytes,
  d.source_modified_at, d.title, d.opening_text, d.reference_kind, d.reference_json, d.updated_at`;

export function loadExternalDocumentFacts(documentIds: readonly string[]) {
  const facts = new Map<string, ExternalDocumentFacts>();
  if (documentIds.length === 0) return facts;
  const rows = openDatabaseConnection().driver.queryAll<ExternalDocumentFacts>(
    `SELECT ${FACT_COLUMNS} FROM json_each(?) j
     CROSS JOIN external_documents d INDEXED BY ${EXTERNAL_DOCUMENT_RESOLVE_INDEX}
       ON d.document_id = j.value AND d.is_present = 1`, [JSON.stringify(documentIds)]);
  for (const row of rows) facts.set(row.document_id, row);
  return facts;
}

export function loadPresentFolderDocumentFacts(folderId: string) {
  return openDatabaseConnection().driver.queryAll<ExternalDocumentFacts>(
    `SELECT ${FACT_COLUMNS} FROM external_documents d INDEXED BY ${EXTERNAL_DOCUMENT_PATH_INDEX}
     WHERE d.folder_id = ? AND d.is_present = 1 ORDER BY d.relative_path COLLATE NOCASE ASC`, [folderId]);
}

export function findPresentFolderDocument(folderId: string, relativePath: string) {
  return openDatabaseConnection().driver.queryOne<{ document_id: string }>(
    `SELECT document_id FROM external_documents INDEXED BY ${EXTERNAL_DOCUMENT_PATH_INDEX}
     WHERE folder_id = ? AND relative_path = ? AND is_present = 1`, [folderId, relativePath]) ?? null;
}

/** Which stored document, if any, a file address in a configured folder names; reads the sources only once. */
export function createExternalSourceLocator() {
  const sources = loadDesktopSourcesByType('external');
  return function locate(absolutePath: string) {
    for (const source of sources) {
      const pathApi = source.path_flavor === 'windows' ? path.win32 : path.posix;
      const relativePath = pathApi.relative(pathApi.resolve(source.root_path), absolutePath).replaceAll('\\', '/');
      const found = findPresentFolderDocument(source.config_ref, relativePath);
      if (!found) continue;
      const resolve = createDesktopSourceAddressResolver(source.source_ref, { requireAvailableRoot: false });
      if (resolve(relativePath) === absolutePath) {
        return { absolute_path: absolutePath, document_id: found.document_id, folder_id: source.config_ref,
          folder_path: source.root_path, relative_path: relativePath };
      }
    }
    return null;
  };
}

export function readExternalDocumentBody(documentId: string) {
  return openDatabaseConnection().driver.queryOne<{ content: string }>(
    'SELECT content FROM external_documents WHERE document_id = ?', [documentId])?.content ?? null;
}

export type ExternalDocumentOrigin =
  | { absolutePath: string; folderPath: string; type: 'local' }
  | { folderPath: string; type: 'mirror' }
  | { type: 'readwise' };

/** Reads folder configuration once and then places any number of documents. */
export function createExternalDocumentPlacer() {
  const folders = new Map(loadExternalSearchFolders().map((folder) => [folder.id, folder]));
  const sources = new Map(loadDesktopSourcesByType('external').map((source) => [source.config_ref, source]));
  const resolvers = new Map<string, (location: string) => string | null>();
  const resolveAddress = (sourceRef: string, location: string) => {
    let resolver = resolvers.get(sourceRef);
    if (!resolver) {
      resolver = createDesktopSourceAddressResolver(sourceRef, { requireAvailableRoot: false });
      resolvers.set(sourceRef, resolver);
    }
    return resolver(location);
  };
  return function place(facts: ExternalDocumentFacts): ExternalDocumentOrigin | null {
    if (isReadwiseExternalFolderId(facts.folder_id)
      || (facts.reference_kind === 'readwise_remote' && parseReadwiseExternalReference(facts.reference_json))) {
      return { type: 'readwise' };
    }
    const folder = folders.get(facts.folder_id);
    if (!folder) return null;
    if (folder.access_mode === 'remote_mirror') {
      return folder.mirror_enabled === false ? null : { folderPath: folder.folder_path, type: 'mirror' };
    }
    const source = sources.get(facts.folder_id);
    const absolutePath = source ? resolveAddress(source.source_ref, facts.relative_path) : null;
    return source && absolutePath ? { absolutePath, folderPath: source.root_path, type: 'local' } : null;
  };
}
