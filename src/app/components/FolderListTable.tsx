import type { CSSProperties, MouseEvent as ReactMouseEvent, ReactNode, RefObject } from 'react';

import type { FolderListField, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { FolderListTextField } from '../../features/nodes/model/folderListFields';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { VirtualListSurface } from '../../shared/ui';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImageSlot } from './FolderListImage';
import { FolderListPickBox } from './FolderListPickBox';
import { useFolderListPosition } from './FolderListPosition';
import { isNumberColumn, resolveFolderListColumns, resolveFolderListTableGrid } from './folderListTableColumns';

const ROW_HEIGHT_PX = 44;
const IMAGE_ROW_HEIGHT_PX = 52;
const getItemKey = (node: Node) => node.id;

export type FolderListTableRow = Omit<FolderListEntryProps, 'lines'> & { readCell: (field: FolderListTextField) => string };

export function FolderListTable({ isEditing, look, nodes, readRow, renderHeading, scrollElementRef, searchQuery }: {
  isEditing: boolean;
  look: FolderListViewLook;
  nodes: Node[];
  readRow: (node: Node) => FolderListTableRow;
  /** The whole heading row, so editing can replace it. */
  renderHeading: (fields: FolderListField[], grid: CSSProperties) => ReactNode;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  searchQuery: string;
}) {
  const t = useTranslation();
  const position = useFolderListPosition(searchQuery, 'table');
  const fields = resolveFolderListColumns(look);
  const { gridTemplateColumns, minWidth } = resolveFolderListTableGrid(fields, isEditing, look.columnWidths);
  const height = look.imageShown ? IMAGE_ROW_HEIGHT_PX : ROW_HEIGHT_PX;
  return (
    // The padding keeps the checkboxes left of the first column inside the part that scrolls sideways.
    <div className="app-scrollbar -ml-6 overflow-x-auto pl-6">
      <div
        aria-label={t('desktop.workspace.folderContents')} aria-rowcount={nodes.length + 1}
        className="relative" role="table" style={{ minWidth }}
      >
        {renderHeading(fields, { gridTemplateColumns })}
        <div role="rowgroup">
          <VirtualListSurface
            accountForOffset
            estimateSize={() => height}
            getItemKey={getItemKey}
            items={nodes}
            {...(position ? { position } : {})}
            renderItem={(node) => <TableRow {...readRow(node)} fields={fields} style={{ gridTemplateColumns, height }} />}
            scrollElementRef={scrollElementRef}
            threshold={100}
          />
        </div>
      </div>
    </div>
  );
}

function TableRow(props: FolderListTableRow & { fields: FolderListField[]; style: CSSProperties }) {
  const openField = props.fields.find((field) => field !== 'image');
  const open = (event: ReactMouseEvent) => props.onClick(event);
  return (
    <div
      className={`relative grid cursor-default items-center border-b border-[var(--role-content-line)] transition-colors ${
        props.highlighted
          ? 'bg-[rgb(var(--role-ink-rgb)/0.06)]'
          : 'hover:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
      }`}
      data-node-bulk-selected={props.bulkSelected ? 'true' : undefined}
      onClick={open}
      role="row"
      style={props.style}
    >
      <FolderListPickBox className="-left-[17px] top-1/2 -translate-y-1/2" {...props} />
      {props.fields.map((field) => {
        if (field === 'image') return <ImageCell key={field} look={props.look} nodeId={props.node.id} onOpen={openField ? null : props.title} />;
        const text = field === 'title' ? props.title : props.readCell(field);
        return (
          <div
            className={`min-w-0 px-2 ${field === 'title' ? 'text-[15px] text-foreground' : 'text-[13px] text-foreground/64'} ${
              isNumberColumn(field) ? 'text-right tabular-nums' : ''
            }`}
            data-testid={`folder-list-cell-${field}-${props.node.id}`} key={field} role="cell"
          >
            {field === openField
              ? <OpenButton title={props.title}>{text}</OpenButton>
              : <span className="block truncate" title={text}>{text}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** Gives the keyboard one stop per row; a click anywhere in the row reaches the same handler. */
function OpenButton({ children, title }: { children: ReactNode; title: string }) {
  return <button aria-label={`Open ${title}`} className="block w-full truncate text-left" type="button">{children}</button>;
}

function ImageCell({ look, nodeId, onOpen }: { look: FolderListViewLook; nodeId: string; onOpen: string | null }) {
  const image = useFolderListCardImage(nodeId);
  const picture = look.imageShown ? (
    <FolderListImageSlot
      className="h-9 w-12 rounded-sm"
      fit={look.imageFit}
      nodeId={nodeId}
      onReject={image.reject}
      ratio={[4, 3]}
      reserveSpace={look.imageReserveSpace}
      source={image.source}
    />
  ) : null;
  return <div className="px-1" role="cell">{onOpen ? <OpenButton title={onOpen}>{picture}</OpenButton> : picture}</div>;
}
