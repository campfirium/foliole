import { removeExternalSource } from '../../features/settings/components/externalSourceManagement';
import type { useTranslation } from '../../shared/localization/LocalizationProvider';
import { reloadExternalLibraryFolders, type ExternalLibraryFolder } from '../../shared/platform/externalLibraryBrowseRepository';
import { refreshRuntimeExternalSearchFolders } from '../../shared/platform/externalSearchRuntimeRepository';
import {
  createDraftExternalSourceFolder,
  invalidateExternalSourceSettingsFoldersCache,
  rebuildExternalSourceSettingsIndex,
  saveExternalSourceSettingsFolders,
  selectExternalSourceSettingsFolderPath
} from '../../shared/platform/externalSourceSettingsRepository';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

export interface ExternalFolderConnectionResult {
  folderId: string;
  folders: ExternalLibraryFolder[];
}

function findConnectedFolder(folders: ExternalLibraryFolder[], draft: ExternalLibraryFolder) {
  return folders.find((folder) => folder.id === draft.id)
    ?? folders.find((folder) => folder.folderPath === draft.folderPath)
    ?? draft;
}

// Save and rebuild results omit managed groups, so the sidebar takes its list from a fresh load.
async function reloadAfterChange(fallback: ExternalLibraryFolder[]) {
  return await reloadExternalLibraryFolders() ?? fallback;
}

// Reading a folder can take long, so it opens right away and fills in as the scan finishes.
function startExternalFolderScan(folderId: string) {
  void rebuildExternalSourceSettingsIndex(folderId)
    .then(() => refreshRuntimeExternalSearchFolders())
    .catch((error) => showAppRuntimeNotice(getExternalFolderConnectionErrorMessage(error), 'error'));
}

export async function connectExternalFolder(currentFolders: ExternalLibraryFolder[]): Promise<ExternalFolderConnectionResult | null> {
  const selectedPath = await selectExternalSourceSettingsFolderPath();
  if (!selectedPath) {
    return null;
  }

  const existing = currentFolders.find((folder) => folder.folderPath === selectedPath);
  if (existing) {
    return { folderId: existing.id, folders: currentFolders };
  }

  const draft = createDraftExternalSourceFolder(selectedPath);
  const saved = await saveExternalSourceSettingsFolders([...currentFolders, draft]);
  const nextFolders = await reloadAfterChange(saved ?? [...currentFolders, draft]);
  startExternalFolderScan(draft.id);
  const connected = findConnectedFolder(nextFolders, draft);
  return { folderId: connected.id, folders: nextFolders };
}

export async function changeExternalFolder(currentFolders: ExternalLibraryFolder[], folderId: string) {
  const selectedPath = await selectExternalSourceSettingsFolderPath();
  if (!selectedPath) return null;
  const nextDraftFolders = currentFolders.map((folder) =>
    folder.id === folderId ? { ...folder, folderPath: selectedPath, updatedAt: new Date().toISOString() } : folder
  );
  const saved = await saveExternalSourceSettingsFolders(nextDraftFolders);
  const nextFolders = await reloadAfterChange(saved ?? nextDraftFolders);
  startExternalFolderScan(folderId);
  return nextFolders;
}

export async function rescanExternalFolder(folderId: string) {
  const rebuilt = await rebuildExternalSourceSettingsIndex(folderId);
  return rebuilt ? reloadAfterChange(rebuilt) : null;
}

/** Resolves to null when the user keeps the folder. */
export async function removeExternalFolder(
  currentFolders: ExternalLibraryFolder[],
  folderId: string,
  t: ReturnType<typeof useTranslation>
) {
  const remaining = currentFolders.filter((folder) => folder.id !== folderId);
  const sourceRef = currentFolders.find((folder) => folder.id === folderId)?.sourceRef;
  // Only provider-backed folders (Live Demo) have no stored source to retire.
  if (!sourceRef) {
    const saved = await saveExternalSourceSettingsFolders(remaining);
    return saved ? reloadAfterChange(saved) : null;
  }
  const removed = await removeExternalSource(sourceRef, invalidateExternalSourceSettingsFoldersCache, t);
  return removed ? reloadAfterChange(remaining) : null;
}

export function getExternalFolderConnectionErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Could not choose folder.';
}

export async function connectAndOpenExternalFolder(args: {
  currentFolders: ExternalLibraryFolder[];
  onOpenFolder: (folderId: string) => void;
  setFolders: (folders: ExternalLibraryFolder[]) => void;
}) {
  try {
    const result = await connectExternalFolder(args.currentFolders);
    if (!result) return;
    args.setFolders(result.folders);
    args.onOpenFolder(result.folderId);
  } catch (error) {
    showAppRuntimeNotice(getExternalFolderConnectionErrorMessage(error), 'error');
  }
}

export async function changeAndOpenExternalFolder(args: {
  currentFolders: ExternalLibraryFolder[];
  folderId: string;
  onOpenFolder: (folderId: string) => void;
  setFolders: (folders: ExternalLibraryFolder[]) => void;
}) {
  try {
    const folders = await changeExternalFolder(args.currentFolders, args.folderId);
    if (!folders) return;
    args.setFolders(folders);
    args.onOpenFolder(args.folderId);
  } catch (error) {
    showAppRuntimeNotice(getExternalFolderConnectionErrorMessage(error), 'error');
  }
}
