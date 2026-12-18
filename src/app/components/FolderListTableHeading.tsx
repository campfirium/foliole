import { useRef, type CSSProperties } from 'react';

import type { FolderListField, FolderListViewLook } from '../../../lib/platform/folderListViewLook';
import type { FolderListFieldData, FolderListTextField } from '../../features/nodes/model/folderListFields';
import { countFolderListFieldValues, type FolderListFilter, type FolderListFilters } from '../../features/nodes/model/folderListFilters';
import { withMovedFolderListField, withoutFolderListField } from '../../features/nodes/model/folderListViewEdits';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FolderListColumnMenu } from './FolderListColumnMenu';
import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListImagePanel } from './FolderListImagePanel';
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

/** Editing a table happens in its heading: drag a column to move it, or take it out. */
export function FolderListTableHeadingEditor({ fields, grid, look, onChange }: {
  fields: FolderListField[]; grid: CSSProperties; look: FolderListViewLook; onChange: (patch: Partial<FolderListViewLook>) => void;
}) {
  const t = useTranslation();
  const dragged = useRef<FolderListField | null>(null);
  return (
    <div className={`${ROW_CLASS} mb-3 items-start py-1.5`} data-view-edit="target" role="row" style={grid}>
      {fields.map((field) => {
        const label = folderListFieldLabel(field, t);
        return (
          <div
            className="min-w-0 px-1" draggable key={field} role="columnheader"
            onDragEnd={() => { dragged.current = null; }}
            onDragOver={(event) => { if (dragged.current) event.preventDefault(); }}
            onDragStart={(event) => {
              dragged.current = field;
              event.dataTransfer.setData('text/plain', '');
            }}
            onDrop={(event) => {
              if (!dragged.current) return;
              event.preventDefault();
              onChange({ lines: withMovedFolderListField(look.lines, dragged.current, field) });
            }}
          >
            {field === 'image' ? <FolderListImagePanel look={look} onChange={onChange} /> : (
              <span className="flex max-w-full cursor-grab items-center rounded-md bg-[rgb(var(--role-ink-rgb)/0.09)] pl-2 text-[13px] leading-6 text-foreground">
                <span className="truncate">{label}</span>
                <button
                  aria-label={t('desktop.folderList.field.remove', { label })}
                  className="ml-auto px-1.5 text-foreground/50 hover:text-foreground"
                  onClick={() => onChange({ lines: withoutFolderListField(look.lines, field) })} type="button"
                >
                  ✕
                </button>
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}
