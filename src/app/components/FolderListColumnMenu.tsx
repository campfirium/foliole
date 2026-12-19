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

/** A table heading: click label to sort directly; hover reveals column funnel without shifting or wrapping text. */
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
  const funnelClass = isFiltered
    ? 'inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm text-[rgb(var(--role-accent-rgb))] hover:bg-[rgb(var(--role-ink-rgb)/0.06)]'
    : `absolute top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-sm bg-[var(--role-content-bg)] text-foreground/48 opacity-0 transition-opacity hover:bg-[rgb(var(--role-ink-rgb)/0.06)] hover:text-foreground focus-visible:opacity-100 group-hover/col:opacity-100 ${
      align === 'right' ? 'left-0.5' : 'right-1.5'
    }`;

  return (
    <div className={`relative flex min-w-0 items-center gap-1 ${align === 'right' ? 'justify-end' : 'justify-start'}`}>
      <button
        aria-label={t('desktop.folderList.table.sortColumn', { field: label })}
        className={`inline-flex min-w-0 items-center gap-1 whitespace-nowrap leading-5 text-foreground/58 transition-colors hover:text-foreground ${
          align === 'right' ? 'justify-end text-right' : 'text-left'
        }`}
        onClick={toggleSort}
        type="button"
      >
        <span className="truncate">{label}</span>
        {isSorted ? <span aria-hidden="true" className="shrink-0">{sort.direction === 'asc' ? '↑' : '↓'}</span> : null}
      </button>
      <AppDropdownMenu>
        <AppDropdownMenuTrigger asChild>
          <button
            aria-label={t('desktop.folderList.table.filterColumn', { field: label })}
            className={funnelClass}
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
