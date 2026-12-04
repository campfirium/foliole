import type { ExternalSourceSettingsFolder } from '../../../shared/platform/externalSourceSettingsRepository';

export function serializeEditableExternalFolders(folders: ExternalSourceSettingsFolder[]) {
  return JSON.stringify(
    folders.filter((folder) => folder.accessMode !== 'remote_mirror').map((folder) => ({
      attachmentMode: 'document_relative_first_then_fixed_root',
      attachmentRootPath: folder.attachmentRootPath?.trim() || null,
      excludedDirs: folder.excludedDirs,
      folderPath: folder.folderPath,
      id: folder.id
    }))
  );
}

/** Takes over what a scan stores, leaving rows and the fields being edited as they are. */
export function mergeExternalFolderScanState(
  current: ExternalSourceSettingsFolder[],
  latest: ExternalSourceSettingsFolder[]
) {
  const byId = new Map(latest.map((folder) => [folder.id, folder]));
  return current.map((folder) => {
    const next = byId.get(folder.id);
    return next ? {
      ...folder,
      documentCount: next.documentCount,
      indexedAt: next.indexedAt,
      lastError: next.lastError,
      status: next.status,
      updatedAt: next.updatedAt
    } : folder;
  });
}
