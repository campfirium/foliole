import path from 'node:path';

import type { NativeExternalSearchBrowseEntry, NativeExternalSearchFolder } from '../../lib/platform/nativeStorageContract.js';

import {
  OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID,
  OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH
} from './externalOpenedDocumentConstants.js';
import { listLocalFiles } from './localFiles.js';

function toLocalOpenedFileEntry(entry: ReturnType<typeof listLocalFiles>[number]): NativeExternalSearchBrowseEntry {
  return {
    absolute_path: entry.absolutePath,
    editable: entry.missingAt === null,
    extension: path.extname(entry.absolutePath).toLowerCase() === '.txt' ? 'txt' : 'md',
    file_name: path.basename(entry.absolutePath),
    file_size: entry.fileSize,
    folder_id: OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID,
    folder_path: OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH,
    imported_node_id: null,
    // A file that failed to open stays an ordinary row; `is_present` false would label it as an archived copy.
    is_present: true,
    last_opened_at: entry.lastOpenedAt,
    modified_at: entry.modifiedAt ?? entry.lastOpenedAt,
    opening_text: null,
    reference: { absolute_path: entry.absolutePath, kind: 'local_path' },
    relative_path: entry.absolutePath,
    source_kind: 'local_file',
    title: entry.title
  };
}

export function loadOpenedFilesBrowseEntries() {
  return listLocalFiles().map(toLocalOpenedFileEntry);
}

export function loadOpenedFilesFolder(): NativeExternalSearchFolder | null {
  const entries = loadOpenedFilesBrowseEntries();
  if (entries.length === 0) {
    return null;
  }
  const latest = entries[0]!.last_opened_at ?? new Date(0).toISOString();
  return {
    attachment_mode: 'document_relative_first_then_fixed_root',
    attachment_root_path: null,
    created_at: latest,
    document_count: entries.length,
    excluded_dirs: [],
    folder_path: OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH,
    id: OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID,
    indexed_at: latest,
    last_error: null,
    status: 'ready',
    updated_at: latest
  };
}
