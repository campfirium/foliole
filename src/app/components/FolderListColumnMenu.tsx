import type { FolderListFieldAlign } from '../../../lib/platform/folderListViewLook';
import {
  folderListSortKeyOfField,
  type FolderListTextField
} from '../../features/nodes/model/folderListFields';
import { isFolderListFilterActive, type FolderListFilter } from '../../features/nodes/model/folderListFilters';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuLabel,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { folderListFieldLabel, folderListSortDirections } from './folderListFieldLabels';
import { FolderListFilterControls } from './FolderListFilterFields';
import { FolderListFilterIcon } from './FolderListViewIcons';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

/** A table heading: click its label to toggle sort directly, or click its funnel icon to filter that column. */
export function FolderListColumnMenu({ align = 'left', countValues, field, filter, onFilter, onSort, sort }: {
  align?: FolderListFieldAlign;
  countValues: () => ReadonlyMap<string, number>;
  field: FolderListTextField;
  filter: FolderListFilter | undefined;
  onFilter: (filter: FolderListFilter) => void;
  onSort: (sort: FolderListSortChoice) => void;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  const key = folderListSortKeyOfField(field);
  const isSorted = sort.key === key;
  const isFiltered = isFolderListFilterActive(filter);
  const label = folderListFieldLabel(field, t);
  const defaultDirection = folderListSortDirections(key, t)[0]?.value ?? 'asc';
  const toggleSort = () => {
    const nextDirection = isSorted ? (sort.direction === 'asc' ? 'desc' : 'asc') : defaultDirection;
    onSort({ direction: nextDirection, key });
  };

  return (
    <div className={`flex min-w-0 items-center gap-1 ${align === 'right' ? 'justify-end' : 'justify-between'}`}>
      <button
        aria-label={t('desktop.folderList.table.sortColumn', { field: label })}
        className={`inline-flex min-w-0 items-center gap-1 text-left leading-snug text-foreground/60 transition-colors hover:text-foreground ${
          align === 'right' ? 'justify-end text-right' : ''
        }`}
        onClick={toggleSort}
        type="button"
      >
        <span className="break-words">{label}</span>
        {isSorted ? <span aria-hidden="true" className="shrink-0">{sort.direction === 'asc' ? '↑' : '↓'}</span> : null}
      </button>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <button
            aria-label={t('desktop.folderList.table.filterColumn', { field: label })}
            className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded transition-opacity hover:bg-foreground/[0.06] ${
              isFiltered
                ? 'text-[rgb(var(--role-accent-rgb))] opacity-100'
                : 'text-foreground/45 opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover/col:opacity-100'
            }`}
            type="button"
          >
            <FolderListFilterIcon className="h-3 w-3" />
          </button>
        </AppDropdownMenuTrigger>
        <AppDropdownMenuContent
          align={align === 'right' ? 'end' : 'start'}
          className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[200px] overflow-y-auto"
        >
          <AppDropdownMenuLabel>{t('desktop.folderList.filter.only')}</AppDropdownMenuLabel>
          <FolderListFilterControls countValues={countValues} field={field} filter={filter} onFilter={onFilter} />
        </AppDropdownMenuContent>
      </AppDropdownMenu>
    </div>
  );
}
