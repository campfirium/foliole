import { isReadwiseExternalFolder, type ExternalLibrarySelection } from '../components/externalLibraryBrowseModel';

import type {
  ExternalLibraryBrowseEntry,
  ExternalLibraryFolder
} from '@/shared/platform/externalLibraryBrowseRepository';

export function retainEntriesForCurrentFolders(
  current: Record<string, ExternalLibraryBrowseEntry[] | undefined>,
  previousFolders: ExternalLibraryFolder[],
  nextFolders: ExternalLibraryFolder[]
) {
  const previousById = new Map(previousFolders.map((folder) => [folder.id, folder]));
  const next: Record<string, ExternalLibraryBrowseEntry[] | undefined> = {};
  let changed = false;

  nextFolders.forEach((folder) => {
    const cachedEntries = current[folder.id];
    if (cachedEntries === undefined) {
      return;
    }
    const previousFolder = previousById.get(folder.id);
    // A changed folder keeps its list until the reload arrives, so the open selection stays put.
    if (previousFolder && previousFolder.folderPath === folder.folderPath) {
      next[folder.id] = cachedEntries;
    } else {
      changed = true;
    }
  });

  if (Object.keys(current).some((folderId) => !Object.prototype.hasOwnProperty.call(next, folderId))) {
    changed = true;
  }

  return changed ? next : current;
}

export function listChangedExternalFolderIds(previousFolders: ExternalLibraryFolder[], nextFolders: ExternalLibraryFolder[]) {
  const previousById = new Map(previousFolders.map((folder) => [folder.id, folder]));
  return nextFolders
    .filter((folder) => {
      const previousFolder = previousById.get(folder.id);
      return previousFolder?.folderPath === folder.folderPath && !isExternalFolderEntryCacheCurrent(previousFolder, folder);
    })
    .map((folder) => folder.id);
}

export function resolveExternalSelectionAfterFoldersChanged(
  current: ExternalLibrarySelection,
  folders: ExternalLibraryFolder[]
): ExternalLibrarySelection {
  // Feed selections do not depend on the external folders.
  if (current.kind === 'root' || current.kind === 'feed' || current.kind === 'feed_item') {
    return current;
  }
  const matchesSelection = current.kind === 'group'
    ? isReadwiseExternalFolder
    : (folder: ExternalLibraryFolder) => folder.id === current.folderId;
  return folders.some(matchesSelection) ? current : { kind: 'root' };
}

function isExternalFolderEntryCacheCurrent(
  previousFolder: ExternalLibraryFolder,
  nextFolder: ExternalLibraryFolder
) {
  return (
    previousFolder.documentCount === nextFolder.documentCount &&
    previousFolder.indexedAt === nextFolder.indexedAt &&
    previousFolder.status === nextFolder.status
  );
}
