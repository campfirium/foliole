import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type Dispatch, type MouseEvent as ReactMouseEvent, type RefObject, type SetStateAction } from 'react';

import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import {
  getCachedRuntimeRemovedSources,
  loadRuntimeRemovedSources,
  refreshRuntimeRemovedSources,
  restoreRuntimeRemovedSource,
  subscribeRuntimeRemovedSources,
  type RuntimeRemovedSourceEntry
} from '../../shared/platform/removedSourcesRuntimeRepository';
import { AppEmptyState } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { openRestoredTopic } from './openRestoredTopic';
import { setSelectedRemovedSource, useSelectedRemovedSource } from './removedSourceSelectionStore';
import { RemovedSourceContextMenu, RemovedSourceRows, RemovedSourcesToolbar } from './RemovedSourcesPanelParts';
import { buildRemovedSourcesTree, getVisibleRemovedSourceRows } from './removedSourcesTree';
import {
  normalizeWorkspaceContentSort,
  resolveDefaultWorkspaceContentSortDirection,
  type WorkspaceContentSortKey,
  type WorkspaceContentSortState
} from './workspaceContentSort';

function useRemovedSources(t: Translate) {
  const snapshot = useSyncExternalStore(
    subscribeRuntimeRemovedSources,
    getCachedRuntimeRemovedSources,
    getCachedRuntimeRemovedSources
  );
  const [errorMessage, setErrorMessage] = useState('');

  async function loadEntries() {
    setErrorMessage('');
    try {
      await refreshRuntimeRemovedSources();
    } catch {
      setErrorMessage(t('desktop.removed.loadFailed'));
    }
  }

  useEffect(() => {
    if (!snapshot.loadedAt || snapshot.isStale) {
      void loadRuntimeRemovedSources().catch(() => setErrorMessage(t('desktop.removed.loadFailed')));
    }
  }, [snapshot.isStale, snapshot.loadedAt, t]);

  const hasLoaded = Boolean(snapshot.loadedAt);
  return { entries: snapshot.entries, errorMessage, hasLoaded, isCurrent: hasLoaded && !snapshot.isStale, loadEntries };
}

/**
 * The shared store holds the selection, so an entry picked in global search stays selected.
 * An outdated list never replaces it, because it may not contain that entry yet.
 */
function useSelectedRemovedEntry(entries: RuntimeRemovedSourceEntry[], isCurrent: boolean) {
  const requested = useSelectedRemovedSource();
  const selectedEntry = entries.find((entry) => entry.id === requested?.id) ?? entries[0] ?? null;

  useEffect(() => {
    if (isCurrent && requested !== selectedEntry) {
      setSelectedRemovedSource(selectedEntry);
    }
  }, [isCurrent, requested, selectedEntry]);

  return selectedEntry;
}

function useRemovedSort() {
  const [sortState, setSortState] = useState<WorkspaceContentSortState>({ direction: 'desc', key: 'deletedAt' });
  const sort = useMemo(() => normalizeWorkspaceContentSort(sortState, ['deletedAt', 'name']), [sortState]);
  return {
    setSortDirection: (direction: WorkspaceContentSortState['direction']) =>
      setSortState((current) => ({ ...current, direction })),
    setSortKey: (key: WorkspaceContentSortKey) =>
      setSortState((current) => ({
        direction: current.key === key ? current.direction : resolveDefaultWorkspaceContentSortDirection(key),
        key
      })),
    sort
  };
}

function toggleCollapsedNode(nodeId: string, setCollapsedNodeIds: Dispatch<SetStateAction<Set<string>>>) {
  setCollapsedNodeIds((current) => {
    const next = new Set(current);
    if (next.has(nodeId)) {
      next.delete(nodeId);
    } else {
      next.add(nodeId);
    }
    return next;
  });
}

function expandAncestors(
  collapsed: Set<string>,
  nodesById: ReturnType<typeof buildRemovedSourcesTree>['nodesById'],
  nodeId: string
) {
  const next = new Set(collapsed);
  let parentNodeId = nodesById[nodeId]?.parentNodeId;
  while (parentNodeId) {
    next.delete(parentNodeId);
    parentNodeId = nodesById[parentNodeId]?.parentNodeId;
  }
  return next.size === collapsed.size ? collapsed : next;
}

function getMenuPosition(event: ReactMouseEvent<HTMLElement>) {
  return {
    left: Math.max(8, Math.min(event.clientX, window.innerWidth - 220)),
    top: Math.max(8, Math.min(event.clientY, window.innerHeight - 72))
  };
}

function useRemovedSourceContextMenu(args: {
  onSelectNode?: (nodeId: string) => void;
  t: Translate;
}) {
  const [contextMenu, setContextMenu] = useState<{ entry: RuntimeRemovedSourceEntry; left: number; top: number } | null>(null);

  function reimportRemovedSource(entry: RuntimeRemovedSourceEntry) {
    setContextMenu(null);
    void restoreRuntimeRemovedSource(entry).then((result) => {
      if (!result || result.status === 'failed') {
        showAppRuntimeNotice(result?.detail?.trim() || args.t('desktop.removed.importFailed'));
        return;
      }
      setSelectedRemovedSource(null);
      if (result.node_id && args.onSelectNode) openRestoredTopic(result.node_id, args.onSelectNode);
    });
  }

  return { contextMenu, reimportRemovedSource, setContextMenu };
}

function renderRemovedSourcesBody(args: {
  collapsedNodeIds: ReadonlySet<string>;
  errorMessage: string;
  hasLoaded: boolean;
  onOpenContextMenu: (entry: RuntimeRemovedSourceEntry, event: ReactMouseEvent<HTMLElement>) => void;
  onSelect: (entry: RuntimeRemovedSourceEntry) => void;
  onToggleCollapse: (nodeId: string) => void;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  selectedId: string | null;
  t: Translate;
  tree: ReturnType<typeof buildRemovedSourcesTree>;
  visibleRows: ReturnType<typeof getVisibleRemovedSourceRows>;
}) {
  if (args.errorMessage) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center px-4 py-6">
        <AppEmptyState description={args.t('desktop.removed.loadRetry')} title={args.errorMessage} />
      </div>
    );
  }
  if (!args.hasLoaded) {
    return <div className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto px-4 py-2" />;
  }
  return (
    <div className="app-scrollbar workspace-region-main-topic min-h-0 flex-1 overflow-y-auto px-4 py-2" ref={args.scrollContainerRef}>
      <RemovedSourceRows
        collapsedNodeIds={args.collapsedNodeIds}
        entryByNodeId={args.tree.entryByNodeId}
        onOpenContextMenu={args.onOpenContextMenu}
        onSelect={args.onSelect}
        onToggleCollapse={args.onToggleCollapse}
        rows={args.visibleRows}
        scrollContainerRef={args.scrollContainerRef}
        selectedId={args.selectedId}
      />
    </div>
  );
}

export function RemovedSourcesPanel(props: { onSelectNode?: (nodeId: string) => void }) {
  const t = useTranslation();
  const { entries, errorMessage, hasLoaded, isCurrent, loadEntries } = useRemovedSources(t);
  const removedSort = useRemovedSort();
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [collapsedNodeIds, setCollapsedNodeIds] = useState<Set<string>>(() => new Set());
  const contextMenu = useRemovedSourceContextMenu({ t, ...definedProps({ onSelectNode: props.onSelectNode }) });
  const selectedId = useSelectedRemovedEntry(entries, isCurrent)?.id ?? null;
  const tree = useMemo(() => buildRemovedSourcesTree(entries, removedSort.sort), [entries, removedSort.sort]);
  useEffect(() => {
    setCollapsedNodeIds((current) => expandAncestors(current, tree.nodesById, `removed-source:${selectedId}`));
  }, [selectedId]);
  const visibleRows = useMemo(() => getVisibleRemovedSourceRows(tree.rows, collapsedNodeIds), [collapsedNodeIds, tree.rows]);
  const hasCollapsedNodes = tree.collapsibleNodeIds.some((nodeId) => collapsedNodeIds.has(nodeId));

  return (
    <aside aria-label={t('desktop.removed.region')} className="workspace-region-main-topic flex min-h-0 min-w-0 flex-1 flex-col text-foreground">
      <RemovedSourcesToolbar
        hasCollapsibleNodes={tree.collapsibleNodeIds.length > 0}
        hasCollapsedNodes={hasCollapsedNodes}
        loadEntries={loadEntries}
        onChangeSortDirection={removedSort.setSortDirection}
        onChangeSortKey={removedSort.setSortKey}
        onToggleCollapseAll={() => setCollapsedNodeIds(hasCollapsedNodes ? new Set() : new Set(tree.collapsibleNodeIds))}
        sortDirection={removedSort.sort.direction}
        sortKey={removedSort.sort.key}
      />
      {renderRemovedSourcesBody({
        collapsedNodeIds,
        errorMessage,
        hasLoaded,
        onOpenContextMenu: (entry, event) => {
          event.preventDefault();
          contextMenu.setContextMenu({ entry, ...getMenuPosition(event) });
        },
        onSelect: setSelectedRemovedSource,
        onToggleCollapse: (nodeId) => toggleCollapsedNode(nodeId, setCollapsedNodeIds),
        scrollContainerRef,
        selectedId,
        t,
        tree,
        visibleRows
      })}
      <RemovedSourceContextMenu
        entry={contextMenu.contextMenu?.entry ?? null}
        left={contextMenu.contextMenu?.left ?? 0}
        onClose={() => contextMenu.setContextMenu(null)}
        onImport={contextMenu.reimportRemovedSource}
        top={contextMenu.contextMenu?.top ?? 0}
      />
    </aside>
  );
}
