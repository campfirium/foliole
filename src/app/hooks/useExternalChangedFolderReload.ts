import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';

import {
  loadExternalLibraryBrowseEntries,
  type ExternalLibraryBrowseEntry,
  type ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';

import { listChangedExternalFolderIds } from './externalLibraryFolderState';

/** Replaces a changed folder's list once the new one has been read. */
export function useExternalChangedFolderReload(
  folders: ExternalLibraryFolder[],
  setEntriesByFolderId: Dispatch<SetStateAction<Record<string, ExternalLibraryBrowseEntry[] | undefined>>>
) {
  const previousFolders = useRef(folders);

  useEffect(() => {
    const changed = listChangedExternalFolderIds(previousFolders.current, folders);
    previousFolders.current = folders;
    for (const folderId of changed) {
      void loadExternalLibraryBrowseEntries(folderId)
        .then((result) => {
          if (result === null) return;
          setEntriesByFolderId((current) => current[folderId] === undefined ? current : { ...current, [folderId]: result });
        })
        .catch((error) => console.error('Failed to reload a changed external folder', error));
    }
  }, [folders, setEntriesByFolderId]);
}
