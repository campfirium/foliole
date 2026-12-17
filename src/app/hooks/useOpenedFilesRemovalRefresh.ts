import { useEffect, type Dispatch, type SetStateAction } from 'react';

import { subscribeOpenedFilesRemoved } from '../../shared/platform/external/openedFilesRemoval';
import {
  loadExternalLibraryBrowseEntries,
  loadExternalLibraryFolders,
  type ExternalLibraryBrowseEntry,
  type ExternalLibraryFolder
} from '../../shared/platform/externalLibraryBrowseRepository';
import type { ExternalLibrarySelection } from '../components/externalLibraryBrowseModel';
import { isOpenedFilesFolderId, OPENED_FILES_FOLDER_ID } from '../components/openedFilesRemovalModel';

import { resolveExternalSelectionAfterFoldersChanged } from './externalLibraryFolderState';

function resolveSelectionAfterRemoval(
  current: ExternalLibrarySelection,
  folders: ExternalLibraryFolder[],
  entries: ExternalLibraryBrowseEntry[]
): ExternalLibrarySelection {
  const next = resolveExternalSelectionAfterFoldersChanged(current, folders);
  if (next.kind !== 'document' || !isOpenedFilesFolderId(next.folderId)) return next;
  if (entries.some((entry) => entry.absolutePath === next.absolutePath)) return next;
  return next.aggregateScope ?? { folderId: next.folderId, kind: 'folder' };
}

/** Reloads the opened list after files are taken off it, and leaves a document that is no longer listed. */
export function useOpenedFilesRemovalRefresh(
  setFolders: Dispatch<SetStateAction<ExternalLibraryFolder[]>>,
  setEntriesByFolderId: Dispatch<SetStateAction<Record<string, ExternalLibraryBrowseEntry[] | undefined>>>,
  setSelection: Dispatch<SetStateAction<ExternalLibrarySelection>>
) {
  useEffect(() => subscribeOpenedFilesRemoved(() => {
    void Promise.all([
      loadExternalLibraryFolders(),
      loadExternalLibraryBrowseEntries(OPENED_FILES_FOLDER_ID)
    ]).then(([folders, entries]) => {
      if (folders === null || entries === null) return;
      setFolders(folders);
      setEntriesByFolderId((current) => ({ ...current, [OPENED_FILES_FOLDER_ID]: entries }));
      setSelection((current) => resolveSelectionAfterRemoval(current, folders, entries));
    });
  }), [setEntriesByFolderId, setFolders, setSelection]);
}
