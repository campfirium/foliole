import { NATIVE_COMMANDS } from '../../../lib/platform/nativeCommands';
import type { NativeTextImportResult } from '../../../lib/platform/nativeImportContract';
import type {
  NativeExternalSearchBrowseEntry,
  NativeExternalSearchFolder,
  NativeExternalSearchPreview
} from '../../../lib/platform/nativeStorageContract';

import { getElectronAPI } from './electronApi';
import {
  toRuntimeExternalSearchBrowseEntry as toBrowseEntry,
  toRuntimeExternalSearchFolder as toFolder,
  toRuntimeExternalSearchPreview as toPreview,
  type RuntimeExternalDocumentReference,
  type RuntimeExternalSearchFolder
} from './external/externalSearchRuntimeMapping';
import { isManagedExternalLibraryFolder } from './externalLibraryBrowseModel';
import { getRuntimeInvoke } from './runtimeInvoke';

export type {
  RuntimeExternalSearchBrowseEntry,
  RuntimeExternalSearchFolder,
  RuntimeExternalSearchPreview
} from './external/externalSearchRuntimeMapping';

type ExternalSearchFoldersListener = (folders: RuntimeExternalSearchFolder[]) => void;

const externalSearchFoldersListeners = new Set<ExternalSearchFoldersListener>();

export function subscribeRuntimeExternalSearchFolders(listener: ExternalSearchFoldersListener) {
  externalSearchFoldersListeners.add(listener);
  return () => {
    externalSearchFoldersListeners.delete(listener);
  };
}

function notifyRuntimeExternalSearchFolders(folders: RuntimeExternalSearchFolder[]) {
  externalSearchFoldersListeners.forEach((listener) => listener(folders));
}

export async function loadRuntimeExternalSearchFolders() {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.loadExternalSearchFolders);
  return Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map((item) => toFolder(item)) : [];
}

export async function loadRuntimeActiveSyncGroupDevice() {
  const runtimeInvoke = getRuntimeInvoke();
  return runtimeInvoke
    ? (await runtimeInvoke(NATIVE_COMMANDS.loadActiveSyncGroupDevice)) === true
    : false;
}

export async function refreshRuntimeExternalSearchFolders() {
  const folders = await loadRuntimeExternalSearchFolders();
  if (folders) {
    notifyRuntimeExternalSearchFolders(folders);
  }
  return folders;
}

function isStoredLocalFolder(folder: RuntimeExternalSearchFolder) {
  return folder.accessMode !== 'remote_mirror' && !isManagedExternalLibraryFolder(folder);
}

export async function saveRuntimeExternalSearchFolders(folders: RuntimeExternalSearchFolder[]) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.saveExternalSearchFolders, {
    folders: folders.filter(isStoredLocalFolder).map((folder) => ({
      attachment_mode: 'document_relative_first_then_fixed_root',
      attachment_root_path: folder.attachmentRootPath,
      excluded_dirs: folder.excludedDirs,
      folder_path: folder.folderPath,
      id: folder.id
    }))
  });
  const nextFolders = Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map((item) => toFolder(item)) : [];
  notifyRuntimeExternalSearchFolders(nextFolders);
  return nextFolders;
}

export async function removeRuntimeExternalSearchFolder(folderId: string) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) return null;
  const result = await runtimeInvoke(NATIVE_COMMANDS.removeExternalSearchFolder, { folder_id: folderId });
  const folders = Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map(toFolder) : [];
  notifyRuntimeExternalSearchFolders(folders);
  return folders;
}

export async function disconnectRuntimeExternalSearchFolder(folderId: string) {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  const result = await invoke(NATIVE_COMMANDS.disconnectExternalSearchFolder, { folder_id: folderId });
  const folders = Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map(toFolder) : [];
  notifyRuntimeExternalSearchFolders(folders);
  return folders;
}

export function previewRuntimeExternalSearchFolderReconnect(folderId: string, folderPath: string) {
  const invoke = getRuntimeInvoke();
  return invoke ? invoke(NATIVE_COMMANDS.previewExternalSearchFolderReconnect, {
    folder_id: folderId, folder_path: folderPath
  }) : null;
}

export async function reconnectRuntimeExternalSearchFolder(folderId: string, folderPath: string) {
  const invoke = getRuntimeInvoke();
  if (!invoke) return null;
  const result = await invoke(NATIVE_COMMANDS.reconnectExternalSearchFolder, {
    folder_id: folderId, folder_path: folderPath
  });
  const folders = Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map(toFolder) : [];
  notifyRuntimeExternalSearchFolders(folders);
  return folders;
}

export async function rebuildRuntimeExternalSearchIndex(folderId?: string) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(
    NATIVE_COMMANDS.rebuildExternalSearchIndex,
    folderId ? { folder_id: folderId } : undefined
  );
  const nextFolders = Array.isArray(result) ? (result as NativeExternalSearchFolder[]).map((item) => toFolder(item)) : [];
  notifyRuntimeExternalSearchFolders(nextFolders);
  return nextFolders;
}

export async function loadRuntimeExternalSearchBrowseEntries(folderId: string) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.loadExternalSearchBrowseEntries, { folder_id: folderId });
  return Array.isArray(result) ? (result as NativeExternalSearchBrowseEntry[]).map((item) => toBrowseEntry(item)) : [];
}

export async function loadRuntimeExternalSearchPreview(
  reference: string | RuntimeExternalDocumentReference,
  options: {
    folderId?: string | undefined;
    sourceKind?: 'external_document' | 'local_file' | undefined;
  } = {}
) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const documentId = documentIdFromReference(reference);
  const result = await runtimeInvoke(NATIVE_COMMANDS.loadExternalSearchPreview, {
    ...(documentId ? { document_id: documentId }
      : typeof reference === 'string' || reference.kind === 'local_path'
        ? { absolute_path: typeof reference === 'string' ? reference : reference.absolutePath }
        : { document_id: reference.documentId }),
    ...(options.folderId ? { folder_id: options.folderId } : {}),
    ...(options.sourceKind ? { source_kind: options.sourceKind } : {})
  });
  return result ? toPreview(result as NativeExternalSearchPreview) : null;
}

export async function importRuntimeExternalSearchDocument(reference: string | RuntimeExternalDocumentReference) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const documentId = documentIdFromReference(reference);
  const args = documentId ? { document_id: documentId }
    : typeof reference === 'string' || reference.kind === 'local_path'
      ? { absolute_path: typeof reference === 'string' ? reference : reference.absolutePath }
      : { document_id: reference.documentId };
  return runtimeInvoke(NATIVE_COMMANDS.importExternalSearchDocument, args) as Promise<NativeTextImportResult | null>;
}

function documentIdFromReference(reference: string | RuntimeExternalDocumentReference) {
  if (typeof reference !== 'string') return reference.kind === 'local_path' ? null : reference.documentId;
  const prefix = reference.startsWith('mirror-document:') ? 'mirror-document:'
    : reference.startsWith('readwise-document:') ? 'readwise-document:' : null;
  return prefix ? reference.slice(prefix.length) : null;
}

export async function openRuntimeExternalDocumentFile(path: string) {
  const runtimeInvoke = getRuntimeInvoke();
  if (!runtimeInvoke) {
    return null;
  }
  const result = await runtimeInvoke(NATIVE_COMMANDS.openExternalDocumentFile, { path });
  return result ? toBrowseEntry(result as NativeExternalSearchBrowseEntry) : null;
}

export function subscribeRuntimeExternalDocumentFileOpened(
  handler: (payload: { absolutePath: string; folderId: string; sourceKind?: 'external_document' | 'local_file' }) => void
) {
  return getElectronAPI()?.onExternalDocumentFileOpened?.(handler) ?? (() => undefined);
}
