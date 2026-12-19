import { useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import { shownFolderListFields } from '../../../lib/platform/folderListViewLook';
import { folderListFieldOfSortKey } from '../../features/nodes/model/folderListFields';
import { activeFolderListFilters, withFolderListFilter } from '../../features/nodes/model/folderListFilters';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

import { AddToVirtualFolderDialog } from './AddToVirtualFolderDialog';
import { FolderListBulkHeader, FolderListPickUndoNotice } from './FolderListBulkHeader';
import { FolderListConditions } from './FolderListConditions';
import { FolderListContextMenu, type FolderListContextMenuState } from './FolderListContextMenu';
import { FolderListFilterMenu } from './FolderListFilterMenu';
import { FolderListScrollSurface } from './FolderListMouseGestureSurface';
import { FolderListSortMenu } from './FolderListSortMenu';
import { FolderListViewCallout } from './FolderListViewCallout';
import { FolderListViewControls } from './FolderListViewControls';
import { FolderListViewedBody } from './FolderListViewedBody';
import { FolderListViewLayout } from './FolderListViewLayout';
import { useFolderListMarquee } from './useFolderListMarquee';
import { useFolderListPickActions } from './useFolderListPickActions';
import { useFolderListPicking } from './useFolderListPicking';
import { useFolderListSelection } from './useFolderListSelection';
import { useFolderListViewed, type FolderListViewed as FolderListViewedModel, type FolderListViewedSource } from './useFolderListViewed';
import { useWorkspaceAddToDive } from './WorkspaceAddToDive';

interface FolderListViewedProps extends FolderListViewedSource {
  activeNodeId?: string | null | undefined;
  folderTitle: string;
  mouseGesturesEnabled?: boolean | undefined;
  onOpenMoveToNode?: ((sourceSnapshot?: CurrentViewTopicSnapshot[]) => void) | undefined;
  onSelectNode: (nodeId: string) => void;
  renderCurrentViewActions: (nodes: Node[]) => ReactNode;
}

function FolderListHeaderActions({ menu, nodesById, trashedNodeIds, viewed }: {
  menu: { open: boolean; setOpen: (open: boolean) => void };
  nodesById: Record<string, Node>;
  trashedNodeIds: readonly string[];
  viewed: FolderListViewedModel;
}) {
  const { draft, filters, look, sort, state } = viewed;
  const columns = look.layout === 'table' && !draft.isEditing ? shownFolderListFields(look) : [];
  const sortField = folderListFieldOfSortKey(sort.key);
  const sortVisibleInTable = look.layout === 'table' && Boolean(sortField && columns.includes(sortField));
  return (
    <>
      <FolderListFilterMenu
        data={viewed.data}
        disabled={draft.isEditing}
        filters={filters}
        nodes={state.childNodes}
        onFilter={(field, filter) => viewed.setFilters((current) => withFolderListFilter(current, field, filter))}
        onInspectField={viewed.setInspectingField}
      />
      {draft.isEditing ? null : (
        <FolderListSortMenu
          compactIconOnly={sortVisibleInTable}
          onChange={viewed.changeSort}
          onFollowView={sort.isOwn ? sort.followView : undefined}
          sort={sort}
        />
      )}
      <FolderListViewControls
        draft={draft} menuOpen={menu.open} nodesById={nodesById} onMenuOpenChange={menu.setOpen} trashedNodeIds={trashedNodeIds}
      />
    </>
  );
}

function useSurfaceHandlers({ isEditing, justDraggedRef, picking, setContextMenu }: {
  isEditing: boolean;
  justDraggedRef: { current: boolean };
  picking: ReturnType<typeof useFolderListPicking>;
  setContextMenu: (next: FolderListContextMenuState | null) => void;
}) {
  const onContextMenu = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (isEditing) return;
    const item = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-folder-list-item-id]') : null;
    const nodeId = item?.dataset.folderListItemId;
    if (!nodeId) return;
    event.preventDefault();
    picking.ensurePicked(nodeId);
    setContextMenu({ nodeId, x: event.clientX, y: event.clientY });
  };
  const onClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (isEditing || justDraggedRef.current || !picking.isPicking) return;
    if (!(event.target instanceof Element) || !event.currentTarget.contains(event.target)) return;
    if (event.target.closest('[data-folder-list-item-id], .folder-list-header, [role="menu"], [data-view-edit]')) return;
    picking.clear();
  };
  return { onClick, onContextMenu };
}

function useViewMenu() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}

/** A folder shown through one of the person's views: how it looks is the view's, what is in it is the folder's. */
export function FolderListViewed(props: FolderListViewedProps) {
  const t = useTranslation();
  const scrollElementRef = useRef<HTMLDivElement | null>(null);
  const viewed = useFolderListViewed(props);
  const { draft, filters, look, state } = viewed;
  const picking = useFolderListPicking(state.filteredNodes, draft.isEditing);
  const marquee = useFolderListMarquee({ disabled: draft.isEditing, picking, surfaceRef: scrollElementRef });
  const pickActions = useFolderListPickActions(picking.pickedIds, props.onOpenMoveToNode, picking.clear);
  const addToDive = useWorkspaceAddToDive();
  const viewMenu = useViewMenu();
  const [indexedIds, setIndexedIds] = useState<string[] | null>(null);
  const [contextMenu, setContextMenu] = useState<FolderListContextMenuState | null>(null);
  const selection = useFolderListSelection({
    activeNodeId: props.activeNodeId, filteredNodes: state.filteredNodes, onSelectNode: props.onSelectNode
  });
  const surface = useSurfaceHandlers({ isEditing: draft.isEditing, justDraggedRef: marquee.justDraggedRef, picking, setContextMenu });
  const openAddToDive = addToDive.open ? () => addToDive.open?.(picking.pickedIds) : undefined;
  const headerOverride = picking.isPicking && !draft.isEditing ? (
    <FolderListBulkHeader actions={pickActions} onAddToDive={openAddToDive} onAddToIndex={() => setIndexedIds(picking.pickedIds)} picking={picking} />
  ) : undefined;

  return (
    <FolderListScrollSurface
      disableUserSelect={!draft.isEditing} hasWideMargins mouseGesturesEnabled={props.mouseGesturesEnabled}
      onClick={surface.onClick} onContextMenu={surface.onContextMenu} onMouseDown={marquee.onMouseDown} surfaceRef={scrollElementRef}
    >
      <section aria-label={t('desktop.folderList.view')} className="mx-auto flex w-full flex-1 flex-col">
        <FolderListViewLayout
          currentViewActions={props.renderCurrentViewActions(state.filteredNodes)} folderTitle={props.folderTitle} headerMode="full"
          headerNotice={!picking.isPicking ? <FolderListPickUndoNotice onDismiss={pickActions.dismissResult} result={pickActions.result} /> : null}
          headerOverride={headerOverride}
          itemCountLabel={state.searchQuery.trim() ? state.itemCountLabel : state.searchResultLabel ?? state.itemCountLabel}
          onChangeSearchQuery={state.setSearchQuery} onChangeSortDirection={state.updateSortDirection} onChangeSortKey={state.updateSortKey}
          searchQuery={state.searchQuery} searchResultLabel={state.searchQuery.trim() ? state.searchResultLabel : null}
          sortDirection={state.sortDirection} sortKey={state.sortKey} t={t}
          viewControls={<FolderListHeaderActions menu={viewMenu} nodesById={props.nodesById} trashedNodeIds={props.trashedNodeIds ?? []} viewed={viewed} />}
          wide={look.layout === 'table' || look.layout === 'cards'}
        >
          <FolderListViewCallout isEditing={draft.isEditing} onExplore={() => viewMenu.setOpen(true)} />
          <FolderListConditions
            conditions={activeFolderListFilters(filters)}
            onClearAll={() => viewed.setFilters({})}
            onRemove={(field) => viewed.setFilters((current) => withFolderListFilter(current, field, {}))}
          />
          <FolderListViewedBody
            activeNodeId={props.activeNodeId} justDraggedRef={marquee.justDraggedRef}
            picking={picking} scrollElementRef={scrollElementRef} selection={selection} viewed={viewed}
          />
        </FolderListViewLayout>
      </section>
      {marquee.marqueeOverlay}
      <FolderListContextMenu
        actions={pickActions} menu={contextMenu} onAddToDive={openAddToDive} onAddToIndex={() => setIndexedIds(picking.pickedIds)}
        onClose={() => setContextMenu(null)} onOpen={(nodeId) => selection.handleSelectNode(nodeId, { ctrlKey: false, metaKey: false, shiftKey: false })}
        onSelectAll={picking.pickAll} pickedCount={picking.pickedIds.length}
      />
      {addToDive.dialog}
      {indexedIds ? <AddToVirtualFolderDialog onClose={() => setIndexedIds(null)} sourceIds={indexedIds} /> : null}
    </FolderListScrollSurface>
  );
}
