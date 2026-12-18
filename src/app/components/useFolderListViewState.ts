import { useMemo, useRef, useState } from 'react';

import {
  DEFAULT_FOLDER_LIST_SORT_DIRECTION,
  resolveDefaultFolderListSortDirection,
  sortFolderListNodes,
  type FolderListSortDirection,
  type FolderListSortKey
} from '../../features/nodes/model/folderListOrdering';
import type { Node } from '../../features/nodes/model/nodeTypes';
import {
  WORKSPACE_LIST_OPENING_FALLBACK,
  getWorkspaceListNodeAuthor,
  getWorkspaceListNodeOpening
} from '../../features/nodes/model/workspaceListNode';

type SortNodes = (nodes: Node[], sortKey: FolderListSortKey, sortDirection: FolderListSortDirection) => Node[];
type UseFolderListViewStateArgs = {
  controlledSearchQuery: string | undefined;
  controlledSortDirection: FolderListSortDirection | undefined;
  controlledSortKey: FolderListSortKey | undefined;
  defaultSortKey: FolderListSortKey;
  /** Narrows the list before searching. */
  filterNodes?: ((nodes: Node[]) => Node[]) | undefined;
  filterSearchResults?: boolean | undefined;
  listedNodes: Node[];
  listRebuildKey: string;
  manualChildOrder?: readonly string[] | null;
  nodeOpenStateById: Record<string, { lastOpenedAt?: string | null } | undefined>;
  onChangeSearchQuery: ((searchQuery: string) => void) | undefined;
  onChangeSortDirection: ((sortDirection: FolderListSortDirection) => void) | undefined;
  onChangeSortKey: ((sortKey: FolderListSortKey) => void) | undefined;
  /** Sorts by any field in either direction; without it a list has the five usual orders. */
  sortNodes?: SortNodes | undefined;
};

function formatItemCount(count: number) {
  return String(count);
}

function resolveControlledValue<T>(controlledValue: T | undefined, uncontrolledValue: T) {
  return controlledValue === undefined ? uncontrolledValue : controlledValue;
}

function resolveEffectiveSortDirection(
  sortKey: FolderListSortKey,
  controlledSortDirection: FolderListSortDirection | undefined,
  uncontrolledSortDirection: FolderListSortDirection
) {
  return sortKey === 'dateLastOpened'
    ? 'desc'
    : resolveControlledValue(controlledSortDirection, uncontrolledSortDirection);
}

function filterFolderListNodes(nodes: Node[], searchQuery: string) {
  const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
  if (!normalizedQuery) {
    return nodes;
  }

  return nodes.filter((node) => {
    const author = getWorkspaceListNodeAuthor(node)?.toLocaleLowerCase() ?? '';
    const opening = getWorkspaceListNodeOpening(node);
    const summary = opening === WORKSPACE_LIST_OPENING_FALLBACK ? '' : opening;
    return (
      node.title.toLocaleLowerCase().includes(normalizedQuery) ||
      author.includes(normalizedQuery) ||
      summary.toLocaleLowerCase().includes(normalizedQuery)
    );
  });
}

function isDynamicFolderListSortKey(sortKey: FolderListSortKey) {
  return sortKey === 'dateLastOpened' || sortKey === 'dateSaved';
}

function buildListMembershipKey(nodes: Node[]) {
  return nodes.map((node) => node.id).join('\u0000');
}

function resolveNodesBySnapshotOrder(nodes: Node[], orderedIds: string[]) {
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  return orderedIds.map((nodeId) => nodesById.get(nodeId)).filter((node): node is Node => Boolean(node));
}

function useSortedFolderListNodes(
  listedNodes: Node[],
  nodeOpenStateById: Record<string, { lastOpenedAt?: string | null } | undefined>,
  sortKey: FolderListSortKey,
  sortDirection: FolderListSortDirection,
  listRebuildKey: string,
  manualChildOrder?: readonly string[] | null,
  sortNodes?: SortNodes
) {
  const dynamicSortSnapshotRef = useRef<{ key: string; orderedIds: string[] } | null>(null);
  const previousSortControlKeyRef = useRef<string | null>(null);
  const listMembershipKey = useMemo(() => buildListMembershipKey(listedNodes), [listedNodes]);
  const sortControlKey = `${sortKey}\u0000${sortDirection}`;
  const dynamicSortSnapshotKey = `${listRebuildKey}\u0000${listMembershipKey}\u0000${sortKey}\u0000${sortDirection}`;

  return useMemo(() => {
    const sort = sortNodes ?? ((nodes: Node[]) => (
      sortFolderListNodes(nodes, sortKey, sortDirection, nodeOpenStateById, manualChildOrder)
    ));
    if (!isDynamicFolderListSortKey(sortKey)) {
      previousSortControlKeyRef.current = sortControlKey;
      return sort(listedNodes, sortKey, sortDirection);
    }
    const snapshot = dynamicSortSnapshotRef.current;
    if (!snapshot || snapshot.key !== dynamicSortSnapshotKey || previousSortControlKeyRef.current !== sortControlKey) {
      const sortedNodes = sort(listedNodes, sortKey, sortDirection);
      dynamicSortSnapshotRef.current = {
        key: dynamicSortSnapshotKey,
        orderedIds: sortedNodes.map((node) => node.id)
      };
      previousSortControlKeyRef.current = sortControlKey;
      return sortedNodes;
    }
    return resolveNodesBySnapshotOrder(listedNodes, snapshot.orderedIds);
  }, [dynamicSortSnapshotKey, listedNodes, manualChildOrder, nodeOpenStateById, sortControlKey, sortDirection, sortKey, sortNodes]);
}

function applyFolderSortDirection(args: {
  controlledSortDirection: FolderListSortDirection | undefined;
  nextSortDirection: FolderListSortDirection;
  onChangeSortDirection: ((sortDirection: FolderListSortDirection) => void) | undefined;
  setUncontrolledSortDirection: (value: FolderListSortDirection) => void;
  /** Last opened only has one direction in lists without views. */
  forced: boolean;
}) {
  const nextDirection = args.forced ? 'desc' : args.nextSortDirection;
  if (args.controlledSortDirection === undefined) {
    args.setUncontrolledSortDirection(nextDirection);
  }
  args.onChangeSortDirection?.(nextDirection);
}

function applyFolderSearchQuery(args: {
  controlledSearchQuery: string | undefined;
  nextSearchQuery: string;
  onChangeSearchQuery: ((searchQuery: string) => void) | undefined;
  setUncontrolledSearchQuery: (value: string) => void;
}) {
  if (args.controlledSearchQuery === undefined) {
    args.setUncontrolledSearchQuery(args.nextSearchQuery);
  }
  args.onChangeSearchQuery?.(args.nextSearchQuery);
}

function applyFolderSortKey(args: {
  controlledSortDirection: FolderListSortDirection | undefined;
  controlledSortKey: FolderListSortKey | undefined;
  nextSortKey: FolderListSortKey;
  onChangeSortDirection: ((sortDirection: FolderListSortDirection) => void) | undefined;
  onChangeSortKey: ((sortKey: FolderListSortKey) => void) | undefined;
  setSortRefreshVersion: (updater: (current: number) => number) => void;
  setUncontrolledSortDirection: (value: FolderListSortDirection) => void;
  setUncontrolledSortKey: (value: FolderListSortKey) => void;
}) {
  const nextSortDirection = resolveDefaultFolderListSortDirection(args.nextSortKey);
  args.setSortRefreshVersion((current) => current + 1);
  if (args.controlledSortKey === undefined) {
    args.setUncontrolledSortKey(args.nextSortKey);
  }
  if (args.controlledSortDirection === undefined) {
    args.setUncontrolledSortDirection(nextSortDirection);
  }
  args.onChangeSortKey?.(args.nextSortKey);
  args.onChangeSortDirection?.(nextSortDirection);
}

function useNarrowedNodes(
  childNodes: Node[], searchQuery: string, args: Pick<UseFolderListViewStateArgs, 'filterNodes' | 'filterSearchResults'>
) {
  const { filterNodes } = args;
  const searches = args.filterSearchResults !== false;
  const keptNodes = useMemo(() => filterNodes ? filterNodes(childNodes) : childNodes, [childNodes, filterNodes]);
  const filteredNodes = useMemo(
    () => searches ? filterFolderListNodes(keptNodes, searchQuery) : keptNodes, [keptNodes, searchQuery, searches]
  );
  return { filteredNodes, isNarrowed: keptNodes !== childNodes || (searches && Boolean(searchQuery.trim())) };
}

export function useFolderListViewState(args: UseFolderListViewStateArgs) {
  const [sortRefreshVersion, setSortRefreshVersion] = useState(0);
  const [uncontrolledSortKey, setUncontrolledSortKey] = useState<FolderListSortKey>(args.defaultSortKey);
  const [uncontrolledSortDirection, setUncontrolledSortDirection] = useState<FolderListSortDirection>(
    DEFAULT_FOLDER_LIST_SORT_DIRECTION
  );
  const [uncontrolledSearchQuery, setUncontrolledSearchQuery] = useState('');
  const searchQuery = resolveControlledValue(args.controlledSearchQuery, uncontrolledSearchQuery);
  const sortKey = resolveControlledValue(args.controlledSortKey, uncontrolledSortKey);
  const sortDirection = args.sortNodes
    ? resolveControlledValue(args.controlledSortDirection, uncontrolledSortDirection)
    : resolveEffectiveSortDirection(sortKey, args.controlledSortDirection, uncontrolledSortDirection);
  const childNodes = useSortedFolderListNodes(args.listedNodes, args.nodeOpenStateById, sortKey, sortDirection, `${args.listRebuildKey}\u0000${sortRefreshVersion}`, args.manualChildOrder, args.sortNodes);
  const { filteredNodes, isNarrowed } = useNarrowedNodes(childNodes, searchQuery, args);
  const itemCount = childNodes.length;
  const itemCountLabel = formatItemCount(itemCount);
  const searchResultLabel = isNarrowed ? `${filteredNodes.length} / ${itemCount}` : null;

  return {
    childNodes,
    filteredNodes,
    itemCountLabel,
    searchQuery,
    searchResultLabel,
    sortDirection,
    sortKey,
    setSearchQuery: (nextSearchQuery: string) => {
      applyFolderSearchQuery({
        controlledSearchQuery: args.controlledSearchQuery,
        nextSearchQuery,
        onChangeSearchQuery: args.onChangeSearchQuery,
        setUncontrolledSearchQuery
      });
    },
    updateSortKey: (nextSortKey: FolderListSortKey) => {
      applyFolderSortKey({
        controlledSortDirection: args.controlledSortDirection,
        controlledSortKey: args.controlledSortKey,
        nextSortKey,
        onChangeSortDirection: args.onChangeSortDirection,
        onChangeSortKey: args.onChangeSortKey,
        setSortRefreshVersion,
        setUncontrolledSortDirection,
        setUncontrolledSortKey
      });
    },
    updateSortDirection: (nextSortDirection: FolderListSortDirection) => {
      applyFolderSortDirection({
        controlledSortDirection: args.controlledSortDirection,
        nextSortDirection,
        onChangeSortDirection: args.onChangeSortDirection,
        setUncontrolledSortDirection,
        forced: !args.sortNodes && sortKey === 'dateLastOpened'
      });
    }
  };
}
