import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { loadExternalDocumentFacts, readExternalDocumentBody } from './externalDocumentCatalog.js';
import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH } from './externalOpenedDocumentConstants.js';
import { resolveExternalSourceLocationByAddress } from './externalSearchCacheRead.js';
import { loadExternalSearchMirrorPreview } from './externalSearchMirrorRead.js';
import { getLocalFileMetadata } from './localFiles.js';
import { loadReadwiseExternalSearchPreview } from './readwiseManagedExternalDocuments.js';

export interface ExternalDocumentText {
  content: string;
  file_name: string;
  folder_path: string;
  modified_at: string | null;
  path: string;
  relative_path: string;
}

const MIRROR_KEY_PREFIX = 'mirror-document:';

function fromPreview(key: string, preview: ReturnType<typeof loadExternalSearchMirrorPreview>): ExternalDocumentText | null {
  return preview ? { content: preview.content, file_name: preview.file_name, folder_path: preview.folder_path,
    modified_at: preview.modified_at ?? null, path: key, relative_path: preview.relative_path } : null;
}

function readFolderDocument(address: string): ExternalDocumentText | null {
  const location = resolveExternalSourceLocationByAddress(address);
  if (!location) return null;
  const facts = loadExternalDocumentFacts([location.document_id]).get(location.document_id);
  return facts ? { content: readExternalDocumentBody(facts.document_id) ?? '', file_name: facts.file_name,
    folder_path: location.folder_path, modified_at: facts.source_modified_at, path: address,
    relative_path: facts.relative_path } : null;
}

// A file opened from outside every configured folder is stored nowhere; its text is the file itself.
async function readOpenedFile(address: string): Promise<ExternalDocumentText | null> {
  const opened = getLocalFileMetadata(address);
  if (!opened || opened.missingAt) return null;
  try {
    return { content: await readFile(opened.absolutePath, 'utf8'), file_name: path.basename(opened.absolutePath),
      folder_path: OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH, modified_at: opened.modifiedAt, path: address,
      relative_path: opened.absolutePath };
  } catch {
    return null;
  }
}

/** The text behind any path an External search result or list can name. */
export async function readExternalDocumentText(key: string): Promise<ExternalDocumentText | null> {
  if (key.startsWith(MIRROR_KEY_PREFIX)) {
    return fromPreview(key, loadExternalSearchMirrorPreview(key.slice(MIRROR_KEY_PREFIX.length)));
  }
  return readFolderDocument(key)
    ?? fromPreview(key, loadReadwiseExternalSearchPreview(key))
    ?? await readOpenedFile(key);
}
