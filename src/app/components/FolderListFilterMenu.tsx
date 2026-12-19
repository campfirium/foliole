import { useState } from 'react';

import type { FolderListFieldData, FolderListTextField } from '../../features/nodes/model/folderListFields';
import {
  activeFolderListFilters,
  countFolderListFieldValues,
  isFolderListFilterActive,
  type FolderListFilter,
  type FolderListFilters
} from '../../features/nodes/model/folderListFilters';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { folderListFieldLabel } from './folderListFieldLabels';
import { FolderListFilterControls } from './FolderListFilterFields';
import { FolderListFilterIcon } from './FolderListViewIcons';

const FILTERABLE_FIELDS: readonly FolderListTextField[] = [
  'state', 'priority', 'excerpts', 'items', 'author', 'title', 'dateSaved', 'dateImported', 'dateLastOpened', 'reads'
];

function FilterFieldList({ filters, onPick }: {
  filters: FolderListFilters;
  onPick: (field: FolderListTextField) => void;
}) {
  const t = useTranslation();
  return (
    <>
      <AppDropdownMenuLabel>{t('desktop.folderList.filter.only')}</AppDropdownMenuLabel>
      {FILTERABLE_FIELDS.map((field) => (
        <AppDropdownMenuItem
          className="justify-between"
          key={field}
          onSelect={(event) => {
            event.preventDefault();
            onPick(field);
          }}
        >
          <span>{folderListFieldLabel(field, t)}</span>
          <span className={isFolderListFilterActive(filters[field]) ? 'text-xs text-[rgb(var(--role-accent-rgb))]' : 'text-foreground/45'}>
            {isFolderListFilterActive(filters[field]) ? `${t('desktop.folderList.filter.filtered')} ›` : '›'}
          </span>
        </AppDropdownMenuItem>
      ))}
    </>
  );
}

/** Universal filter entry available in List, Cards, and Table layouts. */
export function FolderListFilterMenu({ data, disabled, filters, nodes, onFilter, onInspectField }: {
  data: FolderListFieldData;
  disabled?: boolean;
  filters: FolderListFilters;
  nodes: Node[];
  onFilter: (field: FolderListTextField, filter: FolderListFilter) => void;
  onInspectField?: (field: FolderListTextField | null) => void;
}) {
  const t = useTranslation();
  const [selectedField, setSelectedField] = useState<FolderListTextField | null>(null);
  const chooseField = (field: FolderListTextField | null) => {
    setSelectedField(field);
    onInspectField?.(field);
  };
  const activeCount = activeFolderListFilters(filters).length;
  const label = t('desktop.folderList.filter');

  return (
    <AppDropdownMenu onOpenChange={(open) => { if (!open) chooseField(null); }}>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-label={activeCount > 0 ? `${label} (${activeCount})` : label}
          className={`inline-flex h-8 items-center justify-center gap-1 rounded-lg transition-colors disabled:opacity-40 ${
            activeCount > 0
              ? 'bg-[rgb(var(--role-accent-rgb)/0.12)] px-2 text-[rgb(var(--role-accent-rgb))]'
              : 'w-8 text-foreground/64 hover:bg-foreground/[0.06] hover:text-foreground'
          }`}
          disabled={disabled}
          title={label}
          type="button"
        >
          <FolderListFilterIcon />
          {activeCount > 0 ? <span className="text-xs font-medium tabular-nums">{activeCount}</span> : null}
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent
        align="end"
        className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[220px] overflow-y-auto"
        sideOffset={8}
      >
        {selectedField ? (
          <>
            <AppDropdownMenuItem onSelect={(event) => { event.preventDefault(); chooseField(null); }}>
              <span aria-hidden="true">‹</span>
              <span>{folderListFieldLabel(selectedField, t)}</span>
            </AppDropdownMenuItem>
            <AppDropdownMenuSeparator />
            <FolderListFilterControls
              countValues={() => countFolderListFieldValues(nodes, selectedField, data)}
              field={selectedField}
              filter={filters[selectedField]}
              onFilter={(next) => onFilter(selectedField, next)}
            />
          </>
        ) : <FilterFieldList filters={filters} onPick={chooseField} />}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
