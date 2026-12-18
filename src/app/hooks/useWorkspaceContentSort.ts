import { useMemo, useState } from 'react';

import type { FolderListSortKey } from '../../features/nodes/model/folderListOrdering';
import { useRememberedFolderListSort } from '../components/useRememberedFolderListSort';
import {
  resolveDefaultWorkspaceContentSortDirection,
  type WorkspaceContentSortDirection,
  type WorkspaceContentSortKey,
  type WorkspaceContentSortState
} from '../components/workspaceContentSort';

// The side list and the main list name the same orders differently; one stored record serves both.
const FOLDER_KEY_BY_CONTENT_KEY: Record<WorkspaceContentSortKey, FolderListSortKey> = {
  deletedAt: 'dateDeleted',
  importedAt: 'dateImported',
  lastOpenedAt: 'dateLastOpened',
  manual: 'manual',
  modifiedAt: 'dateSaved',
  name: 'name',
  savedAt: 'dateSaved'
};

const CONTENT_KEY_BY_FOLDER_KEY: Partial<Record<FolderListSortKey, WorkspaceContentSortKey>> = {
  dateDeleted: 'deletedAt',
  dateImported: 'importedAt',
  dateLastOpened: 'lastOpenedAt',
  dateSaved: 'modifiedAt',
  manual: 'manual',
  name: 'name'
};

function resolveDirection(key: WorkspaceContentSortKey, direction: WorkspaceContentSortDirection) {
  return key === 'lastOpenedAt' ? 'desc' : key === 'manual' ? 'asc' : direction;
}

/** The sort of one side list, remembered per list and shared with the main list that has the same id. */
export function useWorkspaceContentSort(
  listId: string,
  fallback: WorkspaceContentSortState = { direction: 'desc', key: 'modifiedAt' }
) {
  const [sortRefreshVersion, setSortRefreshVersion] = useState(0);
  const remembered = useRememberedFolderListSort(
    listId,
    { direction: fallback.direction, key: FOLDER_KEY_BY_CONTENT_KEY[fallback.key] },
    fallback.key === 'deletedAt' ? undefined : 'dateDeleted'
  );
  // Only the main list sorts by the other fields.
  const key = CONTENT_KEY_BY_FOLDER_KEY[remembered.key] ?? 'modifiedAt';
  const direction = resolveDirection(key, remembered.direction);
  // Stable while the choice is unchanged, so lists are not re-sorted on every render.
  const sort = useMemo<WorkspaceContentSortState>(() => ({ direction, key }), [direction, key]);
  const save = (next: WorkspaceContentSortState) =>
    remembered.setChoice({ direction: next.direction, key: FOLDER_KEY_BY_CONTENT_KEY[next.key] });

  return {
    setSortDirection: (nextDirection: WorkspaceContentSortDirection) =>
      save({ direction: resolveDirection(key, nextDirection), key }),
    setSortKey: (nextKey: WorkspaceContentSortKey) => {
      setSortRefreshVersion((current) => current + 1);
      save({
        direction: resolveDirection(
          nextKey,
          nextKey === key ? direction : resolveDefaultWorkspaceContentSortDirection(nextKey)
        ),
        key: nextKey
      });
    },
    sortRefreshVersion,
    sort
  };
}
