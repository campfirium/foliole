import { useMemo, useState } from 'react';

import { shownFolderListFields } from '../../../lib/platform/folderListViewLook';
import { folderListFieldOfSortKey, type FolderListTextField } from '../../features/nodes/model/folderListFields';
import {
  activeFolderListFilters,
  filterNodesByFolderListFields,
  type FolderListFilters
} from '../../features/nodes/model/folderListFilters';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useWorkspaceStore } from '../../store/workspaceStore';

import { resolveFolderManualChildOrder, resolveListedFolderNodes } from './folderListManualOrdering';
import { useFolderListFieldData } from './useFolderListFieldData';
import { useFolderListSorter, useFolderListViewSort } from './useFolderListSort';
import { useFolderListViewDraft } from './useFolderListViewDraft';
import { useFolderListViewState } from './useFolderListViewState';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

const NO_TRASH: string[] = [];

export interface FolderListViewedSource {
  folderNodeId?: string;
  nodeOrder?: string[];
  nodes?: Node[];
  nodesById: Record<string, Node>;
  trashedNodeIds?: string[];
  viewListId: string;
}

function useListedNodes(props: FolderListViewedSource, isManual: boolean) {
  const { folderNodeId, nodeOrder, nodes, nodesById, trashedNodeIds } = props;
  return useMemo(() => resolveListedFolderNodes({
    nodesById,
    ...(folderNodeId ? { folderNodeId } : {}),
    ...(nodeOrder ? { nodeOrder } : {}),
    ...(nodes ? { nodes } : {}),
    ...(trashedNodeIds ? { trashedNodeIds } : {}),
    ...(isManual ? { sortKey: 'manual' } : {})
  }), [folderNodeId, isManual, nodeOrder, nodes, nodesById, trashedNodeIds]);
}

/** Puts together the folder's view, its nodes in order, and the filters that hold until the folder is left. */
export function useFolderListViewed(props: FolderListViewedSource) {
  const { nodesById, trashedNodeIds = NO_TRASH, viewListId } = props;
  const manualChildOrder = resolveFolderManualChildOrder(props);
  const draft = useFolderListViewDraft({
    listId: viewListId, nodesById, onViewChange: () => sort.followView(), trashedNodeIds
  });
  const { look } = draft.view;
  const sort = useFolderListViewSort({ isEditing: draft.isEditing, listId: viewListId, look, manualChildOrder });
  const [filters, setFilters] = useState<FolderListFilters>({});
  const [inspectingField, setInspectingField] = useState<FolderListTextField | null>(null);
  const listedNodes = useListedNodes(props, sort.key === 'manual');
  const nodeOpenStateById = useWorkspaceStore((state) => state.nodeOpenStateById);

  const sortField = folderListFieldOfSortKey(sort.key);
  const fieldsKey = [
    ...shownFolderListFields(look),
    ...(sortField ? [sortField] : []),
    ...(inspectingField ? [inspectingField] : []),
    ...activeFolderListFilters(filters).map(([field]) => field)
  ].join(' ');
  const fields = useMemo(() => new Set(fieldsKey.split(' ') as FolderListTextField[]), [fieldsKey]);
  const data = useFolderListFieldData({ fields, nodeOpenStateById, nodes: listedNodes, nodesById, trashedNodeIds });
  const sortNodes = useFolderListSorter(data, manualChildOrder)(sort.key);
  const filterNodes = useMemo(
    () => (nodes: Node[]) => filterNodesByFolderListFields(nodes, filters, data), [data, filters]
  );
  const state = useFolderListViewState({
    controlledSearchQuery: undefined,
    controlledSortDirection: sort.direction,
    controlledSortKey: sort.key,
    defaultSortKey: sort.key,
    filterNodes,
    listedNodes,
    listRebuildKey: viewListId,
    manualChildOrder,
    nodeOpenStateById,
    onChangeSearchQuery: undefined,
    onChangeSortDirection: sort.setDirection,
    onChangeSortKey: sort.setKey,
    sortNodes
  });
  return {
    /** Choosing the same order again sorts anew, as nodes keep their place while the list is open. */
    changeSort: (next: FolderListSortChoice) => {
      state.updateSortKey(next.key);
      sort.set(next);
    },
    data, draft, filters, look, setFilters, setInspectingField, sort, state
  };
}
export type FolderListViewed = ReturnType<typeof useFolderListViewed>;
