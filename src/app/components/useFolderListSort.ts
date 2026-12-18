import { useCallback, useMemo } from 'react';

import { mainViewFolderListSortId } from '../../../lib/platform/folderListSortMemoryContract';
import type { FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import {
  folderListFieldOfSortKey,
  sortNodesByFolderListField,
  type FolderListFieldData
} from '../../features/nodes/model/folderListFields';
import {
  DEFAULT_FOLDER_LIST_SORT_KEY,
  placeReadwiseUnlocatedLast,
  resolveDefaultFolderListSortDirection,
  sortFolderListNodes,
  type FolderListSortDirection,
  type FolderListSortKey
} from '../../features/nodes/model/folderListOrdering';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { readRememberedFolderListSort, rememberFolderListSort } from '../../shared/platform/desktop/folderListSortMemoryStore';

import { useRememberedFolderListSort, type FolderListSortChoice } from './useRememberedFolderListSort';

/** A view without a sort of its own follows the folder: its hand-made order, else the newest change first. */
export function resolveFolderListViewSort(
  look: Pick<FolderListViewLook, 'sort'>, manualChildOrder: readonly string[] | null
): FolderListSortChoice {
  if (look.sort && look.sort.key !== 'dateDeleted') return look.sort;
  const key = manualChildOrder?.length ? 'manual' : DEFAULT_FOLDER_LIST_SORT_KEY;
  return { direction: resolveDefaultFolderListSortDirection(key), key };
}

/** The folder's own sort if someone changed it, else the view's. An edited view always shows its own. */
export function useFolderListViewSort(args: {
  isEditing: boolean;
  listId: string;
  look: FolderListViewLook;
  manualChildOrder: readonly string[] | null;
}) {
  const sortId = mainViewFolderListSortId(args.listId);
  const viewSort = resolveFolderListViewSort(args.look, args.manualChildOrder);
  const remembered = useRememberedFolderListSort(sortId, viewSort, 'dateDeleted');
  const shown = args.isEditing ? viewSort : remembered;
  return {
    direction: shown.direction,
    followView: () => rememberFolderListSort(sortId, viewSort, viewSort),
    isOwn: readRememberedFolderListSort(sortId) !== null,
    key: shown.key,
    set: remembered.setChoice,
    setDirection: remembered.setDirection,
    setKey: remembered.setKey,
    viewSort
  };
}

const PLAIN_ORDERS = new Set<FolderListSortKey>(['dateDeleted', 'dateImported', 'dateSaved', 'manual', 'name']);

export function useFolderListSorter(data: FolderListFieldData, manualChildOrder: readonly string[] | null) {
  // The plain orders need no field data, so a change there must not sort the folder again.
  const plain = useCallback((nodes: Node[], key: FolderListSortKey, direction: FolderListSortDirection) => (
    sortFolderListNodes(nodes, key, direction, {}, manualChildOrder)
  ), [manualChildOrder]);
  const byField = useCallback((nodes: Node[], key: FolderListSortKey, direction: FolderListSortDirection) => {
    const field = folderListFieldOfSortKey(key);
    return field ? placeReadwiseUnlocatedLast(sortNodesByFolderListField(nodes, field, direction, data)) : nodes;
  }, [data]);
  return useMemo(() => (key: FolderListSortKey) => PLAIN_ORDERS.has(key) ? plain : byField, [byField, plain]);
}
