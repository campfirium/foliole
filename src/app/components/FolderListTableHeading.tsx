import { useRef, type CSSProperties } from 'react';

import type { FolderListField, FolderListFieldPart, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { FolderListFieldData, FolderListTextField } from '../../features/nodes/model/folderListFields';
import { countFolderListFieldValues, type FolderListFilter, type FolderListFilters } from '../../features/nodes/model/folderListFilters';
import {
  listFolderListFieldParts,
  listFolderListFields,
  patchFolderListLines,
  withFolderListField,
  withMovedFolderListField
} from '../../features/nodes/model/folderListViewEdits';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListAddField } from './FolderListAddField';
import { FolderListColumnMenu } from './FolderListColumnMenu';
import { FolderListColumnResizer } from './FolderListColumnResizer';
import { FolderListFieldChip } from './FolderListFieldChip';
import { folderListFieldLabel } from './folderListFieldLabels';
import { isNumberColumn } from './folderListTableColumns';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

const ROW_CLASS = 'sticky top-0 z-local-raised grid items-center border-b border-[var(--role-content-line)] text-[12px] leading-5';

function columnAlign(field: FolderListField, part: FolderListFieldPart | undefined) {
  return part?.align ?? (isNumberColumn(field) ? 'right' : 'left');
}

export function FolderListTableHeading({ data, fields, filters, grid, look, nodes, onFilter, onPreviewWidth, onResizeColumn, onSort, sort }: {
  data: FolderListFieldData;
  fields: FolderListField[];
  filters: FolderListFilters;
  grid: CSSProperties;
  look: FolderListViewLook;
  /** Every node of the folder, so a value can be chosen even when the current filter hides it. */
  nodes: Node[];
  onFilter: (field: FolderListTextField, filter: FolderListFilter) => void;
  onPreviewWidth: (field: FolderListField, width: number | null) => void;
  onResizeColumn: (field: FolderListField, width: number | null) => void;
  onSort: (sort: FolderListSortChoice) => void;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  const partsByField = new Map(listFolderListFieldParts(look.lines).map((part) => [part.field, part]));
  return (
    <div className={`${ROW_CLASS} min-h-9 bg-[var(--role-content-bg)] py-1.5`} role="row" style={grid}>
      {fields.map((field) => {
        const align = columnAlign(field, partsByField.get(field));
        return (
          <div
            className={`group/col relative min-w-0 px-2 ${align === 'right' ? 'text-right' : ''}`}
            key={field}
            role="columnheader"
          >
            {field === 'image' ? <span className="text-foreground/56">{folderListFieldLabel(field, t)}</span> : (
              <FolderListColumnMenu
                align={align}
                countValues={() => countFolderListFieldValues(nodes, field, data)}
                field={field}
                filter={filters[field]}
                onFilter={(filter) => onFilter(field, filter)}
                onSort={onSort}
                sort={sort}
              />
            )}
            <FolderListColumnResizer field={field} onCommit={onResizeColumn} onPreview={onPreviewWidth} />
          </div>
        );
      })}
    </div>
  );
}

/** Editing a table happens right in its heading: every column—including image—is the same atomic field chip. */
export function FolderListTableHeadingEditor({ fields, grid, look, onChange, onPreviewWidth, onResizeColumn }: {
  fields: FolderListField[];
  grid: CSSProperties;
  look: FolderListViewLook;
  onChange: (patch: Partial<FolderListViewLook>) => void;
  onPreviewWidth: (field: FolderListField, width: number | null) => void;
  onResizeColumn: (field: FolderListField, width: number | null) => void;
}) {
  const t = useTranslation();
  const dragged = useRef<FolderListField | null>(null);
  const partsByField = new Map(listFolderListFieldParts(look.lines).map((part) => [part.field, part]));
  return (
    <div
      className={`${ROW_CLASS} mb-2 rounded-lg border-[1.5px] border-[rgb(var(--role-accent-rgb)/0.52)] bg-[color-mix(in_srgb,rgb(var(--role-accent-rgb))_5%,var(--role-content-bg))] py-1.5`}
      data-view-edit="target"
      role="row"
      style={grid}
    >
      {fields.map((field) => {
        const part = partsByField.get(field) ?? { field };
        return (
          <div
            className="relative min-w-0 px-1.5"
            key={field}
            onDragOver={(event) => { if (dragged.current) event.preventDefault(); }}
            onDrop={(event) => {
              if (!dragged.current) return;
              event.preventDefault();
              onChange(patchFolderListLines(withMovedFolderListField(look.lines, dragged.current, field)));
              dragged.current = null;
            }}
            role="columnheader"
          >
            <FolderListFieldChip
              fullWidth
              look={look}
              onChange={onChange}
              onDragEnd={() => { dragged.current = null; }}
              onDragStart={(source) => { dragged.current = source; }}
              part={part}
            />
            <FolderListColumnResizer field={field} onCommit={onResizeColumn} onPreview={onPreviewWidth} />
          </div>
        );
      })}
      <div className="px-1" role="columnheader">
        <FolderListAddField
          label={t('desktop.folderList.table.addColumn')}
          onAdd={(field) => onChange(patchFolderListLines(withFolderListField(look.lines, field)))}
          used={listFolderListFields(look.lines)}
        />
      </div>
    </div>
  );
}
