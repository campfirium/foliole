import type { MouseEvent as ReactMouseEvent, MutableRefObject, RefObject } from 'react';

import { readFolderListFieldValue, readFolderListNodeTitle, type FolderListTextField } from '../../features/nodes/model/folderListFields';
import { withFolderListFilter } from '../../features/nodes/model/folderListFilters';
import { resolveFolderListLines } from '../../features/nodes/model/folderListLines';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { getWorkspaceListNodeLastOpenedLabel } from '../../features/nodes/model/workspaceListNode';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListCard } from './FolderListCard';
import { FolderListCards } from './FolderListCards';
import type { FolderListEntryProps } from './folderListEntry';
import { formatFolderListFieldValue } from './folderListFieldLabels';
import { FolderListImageScope } from './FolderListImage';
import { FolderListRow } from './FolderListRow';
import { FolderListRows } from './FolderListRows';
import { FolderListTable } from './FolderListTable';
import { FolderListTableHeading, FolderListTableHeadingEditor } from './FolderListTableHeading';
import { FolderListTemplateEditor } from './FolderListTemplateEditor';
import { FolderListViewEditBar } from './FolderListViewEditBar';
import type { FolderListPicking } from './useFolderListPicking';
import type { useFolderListSelection } from './useFolderListSelection';
import type { FolderListViewed } from './useFolderListViewed';

interface BodyProps {
  activeNodeId: string | null | undefined;
  justDraggedRef?: MutableRefObject<boolean>;
  picking: FolderListPicking;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  selection: ReturnType<typeof useFolderListSelection>;
  viewed: FolderListViewed;
}

function useEntryReader({ activeNodeId, justDraggedRef, picking, selection, viewed }: BodyProps) {
  const t = useTranslation();
  const { data, look } = viewed;
  const readCell = (node: Node, field: FolderListTextField, place: 'cell' | 'line') => (
    formatFolderListFieldValue(field, readFolderListFieldValue(node, field, data), t, place)
  );
  const readEntry = (node: Node): Omit<FolderListEntryProps, 'lines'> => {
    const isEditing = viewed.draft.isEditing;
    const picked = !isEditing && picking.isPicked(node.id);
    const bulkSelected = selection.selectedNodeIds.length > 1 && selection.selectedNodeIds.includes(node.id);
    const stateValue = readFolderListFieldValue(node, 'state', data);
    const handleOpen = (event: ReactMouseEvent) => {
      event.stopPropagation();
      if (isEditing) return;
      selection.handleSelectNode(node.id, { ctrlKey: false, metaKey: false, shiftKey: false });
    };
    const handleSelect = (event: ReactMouseEvent) => {
      if (isEditing || justDraggedRef?.current) return;
      if (event.target instanceof Element && event.target.closest('button')) return;
      event.stopPropagation();
      picking.select(node.id, { additive: event.metaKey || event.ctrlKey, range: event.shiftKey });
    };
    return {
      bulkSelected,
      dimmed: stateValue === 'dismissed' || stateValue === 'shelved',
      highlighted: picking.isPicking ? picked : bulkSelected || activeNodeId === node.id,
      look,
      node,
      onOpen: handleOpen,
      onSelect: handleSelect,
      picked,
      title: readFolderListNodeTitle(node)
    };
  };
  return { readCell, readEntry };
}

function ViewedNodes(props: BodyProps) {
  const { scrollElementRef, viewed } = props;
  const { draft, look, state } = viewed;
  const { readCell, readEntry } = useEntryReader(props);
  const shared = { nodes: state.filteredNodes, scrollElementRef, searchQuery: state.searchQuery };
  // A built-in view shows when a Topic was last opened in place of its import date while sorted by that.
  const showsLastOpened = !look.name && viewed.sort.key === 'dateLastOpened';
  const readLines = (node: Node) => resolveFolderListLines(look.lines, (field) => {
    if (!showsLastOpened || field !== 'dateImported') return readCell(node, field, 'line');
    const lastOpenedAt = viewed.data.nodeOpenStateById[node.id]?.lastOpenedAt;
    return getWorkspaceListNodeLastOpenedLabel(lastOpenedAt === undefined ? {} : { lastOpenedAt });
  });
  if (look.layout === 'table') {
    return (
      <FolderListTable
        {...shared} isEditing={draft.isEditing} look={look}
        readRow={(node) => ({
          ...readEntry(node),
          readCell: (field) => readCell(node, field, 'cell')
        })}
        renderHeading={(fields, grid, onPreviewWidth) => draft.isEditing ? (
          <FolderListTableHeadingEditor
            fields={fields} grid={grid} look={look}
            onChange={draft.change} onPreviewWidth={onPreviewWidth} onResizeColumn={draft.resizeColumn}
          />
        ) : (
          <FolderListTableHeading
            data={viewed.data} fields={fields} filters={viewed.filters} grid={grid} look={look} nodes={state.childNodes}
            onFilter={(field, filter) => viewed.setFilters((filters) => withFolderListFilter(filters, field, filter))}
            onPreviewWidth={onPreviewWidth} onResizeColumn={draft.resizeColumn} onSort={viewed.changeSort} sort={viewed.sort}
          />
        )}
      />
    );
  }
  const template = draft.isEditing ? <FolderListTemplateEditor look={look} onChange={draft.change} /> : null;
  if (look.layout === 'cards') {
    return (
      <FolderListCards
        {...shared} cardsPerRow={look.cardsPerRow} template={template}
        renderItem={(node) => <FolderListCard {...readEntry(node)} lines={readLines(node)} />}
      />
    );
  }
  return (
    <>
      {template ? <div className="py-3.5">{template}</div> : null}
      <FolderListRows {...shared} renderItem={(node) => <FolderListRow {...readEntry(node)} lines={readLines(node)} />} />
    </>
  );
}

/** The folder in its view. While editing, the settings bar and highlighted target sit cleanly separated. */
export function FolderListViewedBody(props: BodyProps) {
  const t = useTranslation();
  const { draft, look, sort, state } = props.viewed;
  return (
    <FolderListImageScope look={look}>
      <div className="relative flex-1">
        {draft.isEditing ? (
          <FolderListViewEditBar
            folderCount={draft.folderCount}
            isNew={draft.isNew}
            look={look}
            onCancel={draft.cancel}
            onChange={draft.change}
            onSave={draft.save}
            onSaveAs={draft.saveAs}
            sort={sort.viewSort}
          />
        ) : null}
        <ViewedNodes {...props} />
        {state.filteredNodes.length === 0 && state.childNodes.length > 0 ? (
          <p className="py-10 text-center text-sm text-foreground/50">{t('desktop.folderList.noMatch')}</p>
        ) : null}
      </div>
    </FolderListImageScope>
  );
}
