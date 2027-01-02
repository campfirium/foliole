import { useEffect, type Dispatch, type SetStateAction } from 'react';

import { subscribeExternalFileTrashed } from '../../shared/platform/external/externalFileTrash';
import {
  loadExternalLibraryBrowseEntries,
  loadExternalLibraryFolders,
  type ExternalLibraryBrowseEntry,
  type ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';
import { OPENED_FILES_FOLDER_ID } from '../components/openedFilesRemovalModel';

/** Reloads the folder a file was trashed from, and the opened list, which may have shown the same file. */
export function useExternalFileTrashRefresh(
  setFolders: Dispatch<SetStateAction<ExternalLibraryFolder[]>>,
  setEntriesByFolderId: Dispatch<SetStateAction<Record<string, ExternalLibraryBrowseEntry[] | undefined>>>
) {
  useEffect(() => subscribeExternalFileTrashed(({ folderId }) => {
    void Promise.all([
      loadExternalLibraryFolders(),
      loadExternalLibraryBrowseEntries(folderId),
      loadExternalLibraryBrowseEntries(OPENED_FILES_FOLDER_ID)
    ]).then(([folders, entries, opened]) => {
      if (folders) setFolders(folders);
      setEntriesByFolderId((current) => ({
        ...current,
        ...(entries ? { [folderId]: entries } : {}),
        ...(opened ? { [OPENED_FILES_FOLDER_ID]: opened } : {})
      }));
    }).catch((error) => console.error('Failed to reload External after a file was trashed', error));
  }), [setEntriesByFolderId, setFolders]);
}
