import { useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from 'react';

import {
  shownFolderListFieldParts,
  type FolderListDensity,
  type FolderListField,
  type FolderListFieldMaxLines,
  type FolderListFieldPart,
  type FolderListViewLook
} from '../../../lib/platform/folderListViewLook';
import type { FolderListFieldValue, FolderListTextField } from '../../features/nodes/model/folderListFields';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { VirtualListSurface } from '../../shared/ui';

import { useFolderListCardImage } from './folderListCardImage';
import type { FolderListEntryProps } from './folderListEntry';
import { FolderListImageSlot } from './FolderListImage';
import { FolderListPickBox } from './FolderListPickBox';
import { useFolderListPosition } from './FolderListPosition';
import { isNumberColumn, resolveFolderListColumns, resolveFolderListTableGrid } from './folderListTableColumns';

const DENSITY_ROW_HEIGHT_PX: Record<FolderListDensity, number> = { compact: 36, normal: 42, relaxed: 48 };
const DENSITY_ROW_PADDING: Record<FolderListDensity, string> = { compact: 'py-1', normal: 'py-1.5', relaxed: 'py-2.5' };
const CLAMP_CLASSES: Record<FolderListFieldMaxLines, string> = {
  0: 'block whitespace-normal break-words',
  1: 'block truncate',
  2: 'line-clamp-2 break-words',
  4: 'line-clamp-4 break-words'
};
const getItemKey = (node: Node) => node.id;

export type FolderListTableRow = Omit<FolderListEntryProps, 'lines'> & {
  readCell: (field: FolderListTextField) => string;
  readingState: FolderListFieldValue;
};

function stateDotClass(state: FolderListFieldValue) {
  if (state === 'active') return 'bg-[rgb(var(--role-accent-rgb))]';
  if (state === 'locked') return 'border border-[rgb(var(--role-accent-rgb)/0.65)] bg-transparent';
  if (state === 'unhandled') return 'bg-foreground/40';
  return 'bg-foreground/22';
}

export function FolderListTable({ isEditing, look, nodes, readRow, renderHeading, scrollElementRef, searchQuery }: {
  isEditing: boolean;
  look: FolderListViewLook;
  nodes: Node[];
  readRow: (node: Node) => FolderListTableRow;
  /** The whole heading row, so editing can replace it. */
  renderHeading: (
    fields: FolderListField[],
    grid: CSSProperties,
    onPreviewWidth: (field: FolderListField, width: number | null) => void
  ) => ReactNode;
  scrollElementRef: RefObject<HTMLDivElement | null>;
  searchQuery: string;
}) {
  const t = useTranslation();
  const [previewWidth, setPreviewWidth] = useState<{ field: FolderListField; width: number } | null>(null);
  const position = useFolderListPosition(searchQuery, 'table');
  const parts = shownFolderListFieldParts(look);
  const partsByField = new Map(parts.map((part) => [part.field, part]));
  const fields = resolveFolderListColumns(look);
  const mergedWidths = previewWidth ? { ...look.columnWidths, [previewWidth.field]: previewWidth.width } : look.columnWidths;
  const { gridTemplateColumns, minWidth } = resolveFolderListTableGrid(fields, isEditing, mergedWidths);
  const hasMultiLine = parts.some((part) => part.field !== 'image' && (part.maxLines ?? 1) !== 1);
  const baseHeight = DENSITY_ROW_HEIGHT_PX[look.density] + (look.imageShown ? 8 : 0);
  const onPreviewWidth = (field: FolderListField, width: number | null) => {
    setPreviewWidth(width === null ? null : { field, width });
  };

  return (
    <div className="-ml-7 pl-7">
      <div
        aria-label={t('desktop.workspace.folderContents')} aria-rowcount={nodes.length + 1}
        className="relative" role="table" style={{ minWidth }}
      >
        {renderHeading(fields, { gridTemplateColumns }, onPreviewWidth)}
        <div role="rowgroup">
          <VirtualListSurface
            accountForOffset
            estimateSize={() => baseHeight}
            getItemKey={getItemKey}
            items={nodes}
            measureItems={hasMultiLine}
            {...(position ? { position } : {})}
            renderItem={(node) => (
              <TableRow
                {...readRow(node)}
                fields={fields}
                hasMultiLine={hasMultiLine}
                partsByField={partsByField}
                style={{ gridTemplateColumns, minHeight: baseHeight }}
              />
            )}
            scrollElementRef={scrollElementRef}
            threshold={100}
          />
        </div>
      </div>
    </div>
  );
}

function TableCell({ field, hasMultiLine, openField, part, row }: {
  field: FolderListTextField;
  hasMultiLine: boolean;
  openField: FolderListField | undefined;
  part: FolderListFieldPart | undefined;
  row: FolderListTableRow;
}) {
  const text = field === 'title' ? row.title : row.readCell(field);
  const align = part?.align ?? (isNumberColumn(field) ? 'right' : 'left');
  const rawMaxLines = part?.maxLines ?? 1;
  const maxLines: FolderListFieldMaxLines = field === 'title' && hasMultiLine && rawMaxLines === 1 ? 2 : rawMaxLines;
  const styleClass = field === 'title' || part?.style === 'primary'
    ? 'text-[14.5px] leading-5 text-foreground'
    : part?.style === 'body' ? 'text-[13.5px] leading-5 text-foreground/74' : 'text-[13px] leading-5 text-foreground/64';
  const body = field === 'state' && text ? (
    <span className={`inline-flex min-w-0 max-w-full items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}>
      <span aria-hidden="true" className={`h-1.5 w-1.5 shrink-0 rounded-full ${stateDotClass(row.readingState)}`} />
      <span className={`min-w-0 ${CLAMP_CLASSES[maxLines]}`} title={text}>{text}</span>
    </span>
  ) : (
    <span className={CLAMP_CLASSES[maxLines]} title={text}>{text}</span>
  );
  return (
    <div
      className={`min-w-0 px-2 ${styleClass} ${align === 'right' ? 'text-right' : ''} ${isNumberColumn(field) ? 'tabular-nums' : ''}`}
      data-testid={`folder-list-cell-${field}-${row.node.id}`}
      role="cell"
    >
      {field === openField ? (
        <OpenButton align={align} onClick={(event) => { event.stopPropagation(); (row.onOpenTitle ?? row.onClick)(event); }} title={row.title}>
          {body}
        </OpenButton>
      ) : body}
    </div>
  );
}

function TableRow(props: FolderListTableRow & {
  fields: FolderListField[];
  hasMultiLine: boolean;
  partsByField: Map<FolderListField, FolderListFieldPart>;
  style: CSSProperties;
}) {
  const openField = props.fields.find((field) => field !== 'image');
  const handleRowClick = (event: ReactMouseEvent) => {
    if (props.onPick) props.onPick(event.shiftKey);
    else props.onClick(event);
  };
  return (
    <div
      className={`group/item relative grid cursor-default ${props.hasMultiLine ? 'items-start' : 'items-center'} border-b border-[var(--role-content-line)] transition-colors ${DENSITY_ROW_PADDING[props.look.density]} ${
        props.dimmed ? 'opacity-62 hover:opacity-92' : ''
      } ${
        props.highlighted
          ? 'bg-[rgb(var(--role-ink-rgb)/0.06)]'
          : 'hover:bg-[color-mix(in_srgb,var(--app-control-bg-hover-color)_75%,transparent)]'
      }`}
      data-node-bulk-selected={props.bulkSelected ? 'true' : undefined}
      data-node-dimmed={props.dimmed ? 'true' : undefined}
      onClick={handleRowClick}
      role="row"
      style={props.style}
    >
      <FolderListPickBox className={`-left-[26px] ${props.hasMultiLine ? 'top-[14px]' : 'top-1/2 -translate-y-1/2'}`} {...props} />
      {props.fields.map((field) => (
        field === 'image' ? (
          <ImageCell key={field} look={props.look} nodeId={props.node.id} onOpen={openField ? null : { handler: props.onOpenTitle ?? props.onClick, title: props.title }} />
        ) : (
          <TableCell field={field} hasMultiLine={props.hasMultiLine} key={field} openField={openField} part={props.partsByField.get(field)} row={props} />
        )
      ))}
    </div>
  );
}

/** Clicking the title button opens the topic (or picks when multi-selecting); clicking non-title table cells picks the row. */
function OpenButton({ align = 'left', children, onClick, title }: {
  align?: 'left' | 'right';
  children: ReactNode;
  onClick: (event: ReactMouseEvent) => void;
  title: string;
}) {
  return (
    <button
      aria-label={`Open ${title}`}
      className={`block w-full transition-colors hover:text-[rgb(var(--role-accent-rgb))] ${align === 'right' ? 'text-right' : 'text-left'}`}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

function ImageCell({ look, nodeId, onOpen }: {
  look: FolderListViewLook;
  nodeId: string;
  onOpen: { handler: (event: ReactMouseEvent) => void; title: string } | null;
}) {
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
  return (
    <div className="px-1" role="cell">
      {onOpen ? (
        <OpenButton onClick={(event) => { event.stopPropagation(); onOpen.handler(event); }} title={onOpen.title}>
          {picture}
        </OpenButton>
      ) : picture}
    </div>
  );
}
