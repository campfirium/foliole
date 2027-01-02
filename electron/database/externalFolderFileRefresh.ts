import { existsSync } from 'node:fs';
import path from 'node:path';

import { createExternalSourceLocator } from './externalDocumentCatalog.js';
import { countPresentExternalDocuments, markExternalDocumentsMissing, upsertExternalDocuments } from './externalDocuments.js';
import { loadRefreshableExternalSearchFolders, updateExternalSearchFolderIndexState } from './externalSearchFolders.js';

function findConfiguredDocument(absolutePath: string) {
  const location = createExternalSourceLocator()(absolutePath);
  if (!location) return null;
  const folder = loadRefreshableExternalSearchFolders().find((item) => item.id === location.folder_id);
  return folder ? { folder, relativePath: location.relative_path } : null;
}

/** Whether the address names a stored document of a folder connected on this computer. */
export function isConfiguredFolderDocument(absolutePath: string) {
  return findConfiguredDocument(absolutePath) !== null;
}

/** A stored document of a configured folder follows the file as soon as it is opened or saved here. */
export function refreshConfiguredFolderDocument(file: {
  absolutePath: string; content: string; fileSize: number; modifiedAt: string; modifiedMs: number;
}) {
  const found = findConfiguredDocument(file.absolutePath);
  if (!found) return;
  upsertExternalDocuments(found.folder, [{
    absolutePath: file.absolutePath,
    content: file.content,
    extension: path.extname(file.absolutePath).toLowerCase() === '.txt' ? 'txt' : 'md',
    fileName: path.basename(file.absolutePath),
    modifiedAt: file.modifiedAt,
    modifiedMs: file.modifiedMs,
    relativePath: found.relativePath,
    sizeBytes: file.fileSize
  }], new Date().toISOString());
}

/** Retires the stored document, and lowers the folder's count, only when the file is gone while its folder can still be read. */
export function retireConfiguredFolderDocument(absolutePath: string, missingAt: string) {
  if (existsSync(absolutePath)) return;
  const found = findConfiguredDocument(absolutePath);
  if (!found || !existsSync(found.folder.folder_path)) return;
  markExternalDocumentsMissing([{ relativePath: found.relativePath }], found.folder.id, missingAt);
  updateExternalSearchFolderIndexState({
    documentCount: countPresentExternalDocuments(found.folder.id),
    folderId: found.folder.id,
    indexedAt: found.folder.indexed_at,
    lastError: found.folder.last_error,
    status: found.folder.status
  });
}
