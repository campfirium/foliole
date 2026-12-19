import {
  folderListSortKeyOfField,
  type FolderListTextField
} from '../../features/nodes/model/folderListFields';
import { isFolderListFilterActive, type FolderListFilter } from '../../features/nodes/model/folderListFilters';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { folderListFieldLabel, folderListSortDirections } from './folderListFieldLabels';
import { FolderListFilterControls } from './FolderListFilterFields';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

/** A table heading: sorts by its column and narrows the list to some of its values. */
export function FolderListColumnMenu({ countValues, field, filter, onFilter, onSort, sort }: {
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
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button className="inline-flex min-w-0 max-w-full items-center gap-1 text-foreground/56 hover:text-foreground" type="button">
          <span className="truncate">{folderListFieldLabel(field, t)}</span>
          {isSorted ? <span aria-hidden="true">{sort.direction === 'asc' ? '↑' : '↓'}</span> : null}
          {isFolderListFilterActive(filter)
            ? <span className="shrink-0 text-[rgb(var(--role-accent-rgb))]">{t('desktop.folderList.filter.filtered')}</span> : null}
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent
        align="start"
        className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[200px] overflow-y-auto"
      >
        {folderListSortDirections(key, t).map((option) => (
          <AppDropdownMenuCheckItem
            checked={isSorted && sort.direction === option.value} key={option.value}
            onSelect={() => onSort({ direction: option.value, key })}
          >
            {option.label}
          </AppDropdownMenuCheckItem>
        ))}
        <AppDropdownMenuSeparator />
        <AppDropdownMenuLabel>{t('desktop.folderList.filter.only')}</AppDropdownMenuLabel>
        <FolderListFilterControls countValues={countValues} field={field} filter={filter} onFilter={onFilter} />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
