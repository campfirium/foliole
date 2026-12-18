import {
  FOLDER_LIST_READING_STATES,
  folderListFieldKind,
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

import { folderListFieldLabel, folderListSortDirections, formatFolderListFieldValue } from './folderListFieldLabels';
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
        {folderListFieldKind(field) === 'enum'
          ? <ValueChoices counts={countValues()} field={field} filter={filter} onFilter={onFilter} />
          : <FilterInputs field={field} filter={filter} onFilter={onFilter} />}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

type FilterProps = {
  field: FolderListTextField; filter: FolderListFilter | undefined; onFilter: (filter: FolderListFilter) => void;
};

function ValueChoices({ counts, field, filter, onFilter }: FilterProps & { counts: ReadonlyMap<string, number> }) {
  const t = useTranslation();
  const chosen = filter?.values ?? [];
  const known: readonly string[] = field === 'state'
    ? FOLDER_LIST_READING_STATES
    : [...counts.keys()].filter(Boolean).sort((left, right) => Number(left) - Number(right));
  return [...known, ''].filter((value) => counts.has(value) || chosen.includes(value)).map((value) => (
    <AppDropdownMenuCheckItem
      checked={chosen.includes(value)} key={value || 'empty'}
      onSelect={(event) => {
        event.preventDefault();
        onFilter({ values: chosen.includes(value) ? chosen.filter((entry) => entry !== value) : [...chosen, value] });
      }}
    >
      <span>{value ? formatFolderListFieldValue(field, value, t) : t('desktop.folderList.filter.empty')}</span>
      <span className="ml-auto pl-4 tabular-nums text-foreground/45">{counts.get(value) ?? 0}</span>
    </AppDropdownMenuCheckItem>
  ));
}

function FilterInputs({ field, filter = {}, onFilter }: FilterProps) {
  const t = useTranslation();
  const kind = folderListFieldKind(field);
  const input = (part: 'contains' | 'from' | 'to', label: string, type: string) => (
    <label className="flex items-center justify-between gap-3 px-2 py-1 text-ui-base text-foreground/78">
      {part === 'contains' ? null : label}
      <input
        aria-label={label}
        className={`h-8 rounded-md border border-[var(--app-control-border-color)] bg-transparent px-2 text-ui-base outline-none focus:border-[rgb(var(--role-accent-rgb))] ${
          type === 'number' ? 'w-20' : type === 'date' ? 'w-36' : 'w-full'
        }`}
        min={type === 'number' ? 0 : undefined}
        onChange={(event) => onFilter({ ...filter, [part]: event.target.value })}
        // The menu would otherwise take typed letters and arrow keys for choosing an item.
        onKeyDown={(event) => { if (event.key !== 'Escape') event.stopPropagation(); }}
        placeholder={part === 'contains' ? label : undefined}
        type={type}
        value={filter[part] ?? ''}
      />
    </label>
  );
  if (kind === 'text') return input('contains', t('desktop.folderList.filter.contains'), 'text');
  return kind === 'number' ? (
    <>
      {input('from', t('desktop.folderList.filter.least'), 'number')}
      {input('to', t('desktop.folderList.filter.most'), 'number')}
    </>
  ) : (
    <>
      {input('from', t('desktop.folderList.filter.from'), 'date')}
      {input('to', t('desktop.folderList.filter.to'), 'date')}
    </>
  );
}
