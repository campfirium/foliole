import { useRef, type ReactNode } from 'react';

import { shownFolderListFields } from '../../../lib/platform/folderListViewLook';
import { folderListFieldOfSortKey } from '../../features/nodes/model/folderListFields';
import { activeFolderListFilters, withFolderListFilter } from '../../features/nodes/model/folderListFilters';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { CurrentViewTopicSnapshot } from '../currentViewTopicSnapshot';

import { FolderListConditions } from './FolderListConditions';
import { FolderListFilterMenu } from './FolderListFilterMenu';
import { FolderListScrollSurface } from './FolderListMouseGestureSurface';
import { FolderListPickBar, FolderListPickToggle } from './FolderListPickBar';
import { FolderListSortMenu } from './FolderListSortMenu';
import { FolderListViewControls } from './FolderListViewControls';
import { FolderListViewedBody } from './FolderListViewedBody';
import { FolderListViewLayout } from './FolderListViewLayout';
import { useFolderListPicking } from './useFolderListPicking';
import { useFolderListSelection } from './useFolderListSelection';
import { useFolderListViewed, type FolderListViewed as FolderListViewedModel, type FolderListViewedSource } from './useFolderListViewed';

interface FolderListViewedProps extends FolderListViewedSource {
  activeNodeId?: string | null | undefined;
  folderTitle: string;
  mouseGesturesEnabled?: boolean | undefined;
  onOpenMoveToNode?: ((sourceSnapshot?: CurrentViewTopicSnapshot[]) => void) | undefined;
  onSelectNode: (nodeId: string) => void;
  renderCurrentViewActions: (nodes: Node[]) => ReactNode;
}

function FolderListHeaderActions({ nodesById, trashedNodeIds, viewed }: {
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
      <FolderListViewControls draft={draft} nodesById={nodesById} trashedNodeIds={trashedNodeIds} />
    </>
  );
}

/** A folder shown through one of the person's views: how it looks is the view's, what is in it is the folder's. */
export function FolderListViewed(props: FolderListViewedProps) {
  const t = useTranslation();
  const scrollElementRef = useRef<HTMLDivElement | null>(null);
  const viewed = useFolderListViewed(props);
  const { draft, filters, look, state } = viewed;
  const picking = useFolderListPicking(state.filteredNodes);
  const selection = useFolderListSelection({
    activeNodeId: props.activeNodeId, filteredNodes: state.filteredNodes, onSelectNode: props.onSelectNode
  });
  return (
    <FolderListScrollSurface hasWideMargins mouseGesturesEnabled={props.mouseGesturesEnabled} surfaceRef={scrollElementRef}>
      <section aria-label={t('desktop.folderList.view')} className="mx-auto flex w-full flex-1 flex-col">
        <FolderListViewLayout
          currentViewActions={props.renderCurrentViewActions(state.filteredNodes)}
          folderTitle={props.folderTitle}
          headerMode="full"
          itemCountLabel={state.searchQuery.trim() ? state.itemCountLabel : state.searchResultLabel ?? state.itemCountLabel}
          marginControl={draft.isEditing ? null : <FolderListPickToggle picking={picking} />}
          onChangeSearchQuery={state.setSearchQuery}
          onChangeSortDirection={state.updateSortDirection}
          onChangeSortKey={state.updateSortKey}
          searchQuery={state.searchQuery}
          searchResultLabel={state.searchResultLabel}
          sortDirection={state.sortDirection}
          sortKey={state.sortKey}
          t={t}
          viewControls={<FolderListHeaderActions nodesById={props.nodesById} trashedNodeIds={props.trashedNodeIds ?? []} viewed={viewed} />}
          wide={look.layout === 'table'}
        >
          <FolderListConditions
            conditions={activeFolderListFilters(filters)}
            onClearAll={() => viewed.setFilters({})}
            onRemove={(field) => viewed.setFilters((current) => withFolderListFilter(current, field, {}))}
          />
          <FolderListViewedBody {...{ picking, scrollElementRef, selection, viewed }} activeNodeId={props.activeNodeId} />
          {picking.isPicking && !draft.isEditing ? (
            <FolderListPickBar onOpenMoveToNode={props.onOpenMoveToNode} picking={picking} />
          ) : null}
        </FolderListViewLayout>
      </section>
    </FolderListScrollSurface>
  );
}
