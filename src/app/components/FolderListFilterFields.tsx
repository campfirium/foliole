import {
  FOLDER_LIST_READING_STATES,
  folderListFieldKind,
  type FolderListTextField
} from '../../features/nodes/model/folderListFields';
import type { FolderListFilter } from '../../features/nodes/model/folderListFilters';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppDropdownMenuCheckItem } from '../../shared/ui';

import { formatFolderListFieldValue } from './folderListFieldLabels';

export interface FolderListFilterControlProps {
  countValues: () => ReadonlyMap<string, number>;
  field: FolderListTextField;
  filter: FolderListFilter | undefined;
  onFilter: (filter: FolderListFilter) => void;
}

/** Shared filter controls used by both the header Filter menu and table column menus. */
export function FolderListFilterControls({ countValues, field, filter, onFilter }: FolderListFilterControlProps) {
  if (folderListFieldKind(field) === 'enum') {
    return <EnumChoices counts={countValues()} field={field} filter={filter} onFilter={onFilter} />;
  }
  return <TextOrRangeInputs field={field} filter={filter} onFilter={onFilter} />;
}

function EnumChoices({ counts, field, filter, onFilter }: {
  counts: ReadonlyMap<string, number>;
  field: FolderListTextField;
  filter: FolderListFilter | undefined;
  onFilter: (filter: FolderListFilter) => void;
}) {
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
      <span>{value ? formatFolderListFieldValue(field, value, t, 'filter') : t('desktop.folderList.filter.empty')}</span>
      <span className="ml-auto pl-4 tabular-nums text-foreground/45">{counts.get(value) ?? 0}</span>
    </AppDropdownMenuCheckItem>
  ));
}

function TextOrRangeInputs({ field, filter = {}, onFilter }: {
  field: FolderListTextField;
  filter: FolderListFilter | undefined;
  onFilter: (filter: FolderListFilter) => void;
}) {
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
