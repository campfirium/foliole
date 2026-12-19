import { useRef, type CSSProperties } from 'react';

import type { FolderListField, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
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
import { FolderListFieldChip } from './FolderListFieldChip';
import { folderListFieldLabel } from './folderListFieldLabels';
import { isNumberColumn } from './folderListTableColumns';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

const ROW_CLASS = 'grid items-center border-b border-[var(--role-content-line)] text-[12px] leading-5';

export function FolderListTableHeading({ data, fields, filters, grid, nodes, onFilter, onSort, sort }: {
  data: FolderListFieldData;
  fields: FolderListField[];
  filters: FolderListFilters;
  grid: CSSProperties;
  /** Every node of the folder, so a value can be chosen even when the current filter hides it. */
  nodes: Node[];
  onFilter: (field: FolderListTextField, filter: FolderListFilter) => void;
  onSort: (sort: FolderListSortChoice) => void;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  return (
    <div className={`${ROW_CLASS} h-9`} role="row" style={grid}>
      {fields.map((field) => (
        <div className={`min-w-0 px-2 ${isNumberColumn(field) ? 'text-right' : ''}`} key={field} role="columnheader">
          {field === 'image' ? <span className="text-foreground/56">{folderListFieldLabel(field, t)}</span> : (
            <FolderListColumnMenu
              countValues={() => countFolderListFieldValues(nodes, field, data)} field={field} filter={filters[field]}
              onFilter={(filter) => onFilter(field, filter)} onSort={onSort} sort={sort}
            />
          )}
        </div>
      ))}
    </div>
  );
}

/** Editing a table happens right in its heading: every column—including image—is the same atomic field chip. */
export function FolderListTableHeadingEditor({ fields, grid, look, onChange }: {
  fields: FolderListField[];
  grid: CSSProperties;
  look: FolderListViewLook;
  onChange: (patch: Partial<FolderListViewLook>) => void;
}) {
  const t = useTranslation();
  const dragged = useRef<FolderListField | null>(null);
  const partsByField = new Map(listFolderListFieldParts(look.lines).map((part) => [part.field, part]));
  return (
    <div
      className={`${ROW_CLASS} mb-2 rounded-lg border-[1.5px] border-[rgb(var(--role-accent-rgb)/0.52)] bg-[rgb(var(--role-accent-rgb)/0.04)] py-1.5`}
      data-view-edit="target"
      role="row"
      style={grid}
    >
      {fields.map((field) => {
        const part = partsByField.get(field) ?? { field };
        return (
          <div
            className="min-w-0 px-1"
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
