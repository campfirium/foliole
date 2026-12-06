import type {
  NativeExternalSearchAttachmentMode,
  NativeExternalSearchBrowseEntry,
  NativeExternalSearchFolder,
  NativeExternalSearchPreview
} from '../../../../lib/platform/nativeStorageContract';

export interface RuntimeExternalSearchFolder {
  accessMode?: 'local' | 'remote_mirror';
  attachmentMode: NativeExternalSearchAttachmentMode;
  attachmentRootPath: string | null;
  createdAt: string;
  documentCount: number;
  excludedDirs: string[];
  folderPath: string;
  id: string;
  indexedAt: string | null;
  /** A built-in read-only example: it cannot be changed, rescanned, removed or imported from. */
  isSample?: boolean;
  lastError: string | null;
  mirrorEnabled?: boolean;
  sourceExecutable?: boolean;
  sourceHostName?: string;
  sourceHostPlatform?: string;
  sourceRef?: string;
  status: 'error' | 'idle' | 'indexing' | 'ready';
  updatedAt: string;
}

export interface RuntimeExternalSearchPreview {
  absolutePath: string;
  content: string;
  editable?: boolean | undefined;
  extension: 'md' | 'txt';
  fileName: string;
  fileSize?: number | null;
  folderId: string;
  folderPath: string;
  importedNodeId?: string | null;
  isPresent?: boolean | undefined;
  lastOpenedAt?: string | null;
  modifiedAt?: string | null;
  documentId?: string;
  reference?: RuntimeExternalDocumentReference;
  relativePath: string;
  sourceKind?: 'external_document' | 'local_file' | undefined;
}

export interface RuntimeExternalSearchBrowseEntry extends Omit<RuntimeExternalSearchPreview, 'content' | 'modifiedAt'> {
  modifiedAt: string;
  openingText: string | null;
  title: string;
}

export type RuntimeExternalDocumentReference =
  | { absolutePath: string; kind: 'local_path' }
  | { documentId: string; kind: 'mirror_document' }
  | { documentId: string; kind: 'readwise_remote'; readerUrl: string | null; sourceUrl: string | null };

function referenceOf(value: NativeExternalSearchPreview | NativeExternalSearchBrowseEntry) {
  return value.reference ?? ('absolute_path' in value
    ? { absolute_path: value.absolute_path, kind: 'local_path' as const }
    : { document_id: value.document_id, kind: 'mirror_document' as const });
}

function commonDocumentFields(value: NativeExternalSearchPreview | NativeExternalSearchBrowseEntry) {
  const reference = referenceOf(value);
  return {
    absolutePath: 'absolute_path' in value
      ? value.absolute_path
      : `${reference.kind === 'readwise_remote' ? 'readwise-document' : 'mirror-document'}:${value.document_id}`,
    editable: value.editable,
    extension: value.extension,
    fileName: value.file_name,
    fileSize: value.file_size ?? null,
    folderId: value.folder_id,
    folderPath: value.folder_path,
    importedNodeId: value.imported_node_id ?? null,
    isPresent: value.is_present,
    lastOpenedAt: value.last_opened_at ?? null,
    ...('document_id' in value ? { documentId: value.document_id } : {}),
    reference: reference.kind === 'local_path'
      ? { absolutePath: reference.absolute_path, kind: 'local_path' as const }
      : reference.kind === 'readwise_remote'
        ? {
            documentId: reference.document_id, kind: 'readwise_remote' as const,
            readerUrl: reference.reader_url, sourceUrl: reference.source_url
          }
        : { documentId: reference.document_id, kind: 'mirror_document' as const },
    relativePath: value.relative_path,
    sourceKind: value.source_kind
  };
}

export function toRuntimeExternalSearchFolder(value: NativeExternalSearchFolder): RuntimeExternalSearchFolder {
  return {
    accessMode: value.access_mode ?? 'local', attachmentMode: value.attachment_mode,
    attachmentRootPath: value.attachment_root_path, createdAt: value.created_at,
    documentCount: value.document_count, excludedDirs: value.excluded_dirs, folderPath: value.folder_path,
    id: value.id, indexedAt: value.indexed_at, lastError: value.last_error,
    mirrorEnabled: value.mirror_enabled !== false, sourceExecutable: value.source_executable === true,
    ...(value.source_host_name === undefined ? {} : { sourceHostName: value.source_host_name }),
    ...(value.source_host_platform === undefined ? {} : { sourceHostPlatform: value.source_host_platform }),
    ...(value.source_ref === undefined ? {} : { sourceRef: value.source_ref }),
    status: value.status, updatedAt: value.updated_at
  };
}

export function toRuntimeExternalSearchPreview(value: NativeExternalSearchPreview): RuntimeExternalSearchPreview {
  return { ...commonDocumentFields(value), content: value.content, modifiedAt: value.modified_at ?? null };
}

export function toRuntimeExternalSearchBrowseEntry(value: NativeExternalSearchBrowseEntry): RuntimeExternalSearchBrowseEntry {
  return { ...commonDocumentFields(value), modifiedAt: value.modified_at, openingText: value.opening_text, title: value.title };
}
