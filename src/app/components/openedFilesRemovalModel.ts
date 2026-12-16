import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from '../../../lib/core/database/managedExternalFolderIds';
import type { ExternalLibraryBrowseEntry } from '../../shared/platform/externalLibraryBrowseRepository';

import { resolveExternalEntryDirectoryPath } from './externalLibraryBrowseModel';
import type { ExternalTreeRowRecord } from './ExternalLibrarySectionModel';

export const OPENED_FILES_FOLDER_ID = OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID;

export function isOpenedFilesFolderId(folderId: string) {
  return folderId === OPENED_FILES_FOLDER_ID;
}

/**
 * What removing a sidebar row takes off the opened list: everything for the Opened row itself (`null`),
 * the files under a directory row, and nothing (`undefined`) for rows of any other folder.
 */
export function resolveOpenedRowRemoval(
  row: Pick<ExternalTreeRowRecord, 'selection'>,
  entriesByFolderId: Record<string, ExternalLibraryBrowseEntry[] | undefined>
): { paths: string[] | null } | undefined {
  const selection = row.selection;
  if (!('folderId' in selection) || !isOpenedFilesFolderId(selection.folderId)) return undefined;
  if (selection.kind === 'folder') return { paths: null };
  if (selection.kind !== 'directory') return undefined;
  const prefix = `${selection.directoryPath}/`;
  const paths = (entriesByFolderId[selection.folderId] ?? [])
    .filter((entry) => {
      const directory = resolveExternalEntryDirectoryPath(entry.relativePath);
      return directory === selection.directoryPath || directory.startsWith(prefix);
    })
    .map((entry) => entry.absolutePath);
  return paths.length > 0 ? { paths } : undefined;
}
