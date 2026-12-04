import { normalizeStoredImportLocator } from '../../lib/core/database/storedImportLocatorSchema.js';
import type {
  NativeExternalSearchBrowseEntry,
  NativeExternalSearchPreview
} from '../../lib/platform/nativeStorageContract.js';

import {
  createDesktopSourceAddressResolver,
  type DesktopSourceRecord,
  loadDesktopSourceByConfig
} from './desktopSources.js';
import {
  createExternalSourceLocator,
  type ExternalDocumentFacts,
  loadExternalDocumentFacts,
  loadPresentFolderDocumentFacts,
  readExternalDocumentBody
} from './externalDocumentCatalog.js';
import {
  loadImportedNodeIdsForAddresses,
  resolveImportedNodeIdForExternalDocument
} from './externalDocumentImportVisibility.js';
import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from './externalOpenedDocumentConstants.js';
import { loadExternalSearchFolders } from './externalSearchFolders.js';
import { loadExternalSearchMirrorBrowseEntries } from './externalSearchMirrorRead.js';
import { resolveExternalPreviewSourceContent, rewriteExternalPreviewContent } from './externalSearchPreviewContent.js';
import { loadLocalFileOpenTimes } from './localFiles.js';
import { loadOpenedFilesBrowseEntries } from './openedFiles.js';
import {
  isReadwiseExternalFolderId,
  loadReadwiseExternalSearchBrowseEntries,
  loadReadwiseExternalSearchPreview
} from './readwiseManagedExternalDocuments.js';

function loadFolderBrowseEntries(source: DesktopSourceRecord): NativeExternalSearchBrowseEntry[] {
  const resolveAddress = createDesktopSourceAddressResolver(source.source_ref, { requireAvailableRoot: false });
  const located = loadPresentFolderDocumentFacts(source.config_ref).flatMap((facts) => {
    const address = resolveAddress(facts.relative_path);
    return address ? [{ address, facts }] : [];
  });
  const addresses = located.map((item) => item.address);
  const imported = loadImportedNodeIdsForAddresses(addresses);
  const openedAt = loadLocalFileOpenTimes(addresses);
  return located.map(({ address, facts }) => ({
    absolute_path: address,
    extension: facts.extension,
    file_name: facts.file_name,
    folder_id: facts.folder_id,
    folder_path: source.root_path,
    imported_node_id: imported.get(normalizeStoredImportLocator(address)) ?? null,
    is_present: true,
    last_opened_at: openedAt.get(address) ?? null,
    modified_at: facts.source_modified_at,
    opening_text: facts.opening_text,
    reference: { absolute_path: address, kind: 'local_path' },
    relative_path: facts.relative_path,
    title: facts.title
  }));
}

export function loadExternalSearchBrowseEntries(folderId: string): NativeExternalSearchBrowseEntry[] {
  const mirrorEntries = loadExternalSearchMirrorBrowseEntries(folderId);
  if (mirrorEntries) return mirrorEntries;
  if (isReadwiseExternalFolderId(folderId)) {
    return loadReadwiseExternalSearchBrowseEntries(folderId);
  }
  if (folderId === OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID) {
    return loadOpenedFilesBrowseEntries();
  }
  const source = loadDesktopSourceByConfig('external', folderId);
  return source ? loadFolderBrowseEntries(source) : [];
}

// Looks the address up per folder; walking every indexed document would make each open scale with the library.
export function resolveExternalSourceLocationByAddress(absolutePath: string) {
  return createExternalSourceLocator()(absolutePath);
}

function toFolderPreview(facts: ExternalDocumentFacts, location: { absolute_path: string; folder_path: string }) {
  const address = location.absolute_path;
  const folder = loadExternalSearchFolders().find((item) => item.id === facts.folder_id) ?? null;
  const content = resolveExternalPreviewSourceContent(readExternalDocumentBody(facts.document_id) ?? '', address);
  return {
    absolute_path: address,
    content: facts.extension === 'md' ? rewriteExternalPreviewContent(content, address, folder) : content,
    editable: false,
    extension: facts.extension,
    file_name: facts.file_name,
    folder_id: facts.folder_id,
    folder_path: location.folder_path,
    imported_node_id: resolveImportedNodeIdForExternalDocument(address),
    is_present: true,
    last_opened_at: loadLocalFileOpenTimes([address]).get(address) ?? null,
    modified_at: facts.source_modified_at,
    reference: { absolute_path: address, kind: 'local_path' },
    relative_path: facts.relative_path,
    source_kind: 'external_document'
  } satisfies NativeExternalSearchPreview;
}

export function loadExternalSearchPreview(absolutePath: string): NativeExternalSearchPreview | null {
  const location = resolveExternalSourceLocationByAddress(absolutePath);
  if (!location) return loadReadwiseExternalSearchPreview(absolutePath);
  const facts = loadExternalDocumentFacts([location.document_id]).get(location.document_id);
  return facts ? toFolderPreview(facts, location) : null;
}
