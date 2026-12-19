import { resolveDefaultFolderListSortDirection, type FolderListSortKey } from '../../features/nodes/model/folderListOrdering';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuLabel,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger
} from '../../shared/ui';

import { folderListSortDirections, folderListSortLabel } from './folderListFieldLabels';
import { FolderListChevronIcon, FolderListSortIcon } from './FolderListViewIcons';
import type { FolderListSortChoice } from './useRememberedFolderListSort';

const USUAL_KEYS: FolderListSortKey[] = ['dateSaved', 'dateLastOpened', 'dateImported', 'name', 'manual'];
const OTHER_KEYS: FolderListSortKey[] = [
  'author', 'opening', 'state', 'excerpts', 'items', 'reads', 'lastHandled', 'nextAt', 'priority'
];

function SortMenuItems({ onChange, onFollowView, sort }: {
  onChange: (sort: FolderListSortChoice) => void;
  onFollowView?: (() => void) | undefined;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  const directions = folderListSortDirections(sort.key, t);
  const keyItem = (key: FolderListSortKey) => (
    <AppDropdownMenuCheckItem
      checked={sort.key === key} key={key}
      onSelect={() => onChange({ direction: resolveDefaultFolderListSortDirection(key), key })}
    >
      {folderListSortLabel(key, t)}
    </AppDropdownMenuCheckItem>
  );
  return (
    <>
      {onFollowView ? (
        <>
          <AppDropdownMenuCheckItem checked={false} onSelect={onFollowView}>{t('desktop.folderList.view.follow')}</AppDropdownMenuCheckItem>
          <AppDropdownMenuSeparator />
        </>
      ) : null}
      {directions.map((option) => (
        <AppDropdownMenuCheckItem
          checked={sort.direction === option.value} key={option.value}
          onSelect={() => onChange({ direction: option.value, key: sort.key })}
        >
          {option.label}
        </AppDropdownMenuCheckItem>
      ))}
      {directions.length > 0 ? <AppDropdownMenuSeparator /> : null}
      <AppDropdownMenuLabel>{t('desktop.sort.sortBy')}</AppDropdownMenuLabel>
      {USUAL_KEYS.map(keyItem)}
      <AppDropdownMenuSeparator />
      {OTHER_KEYS.map(keyItem)}
    </>
  );
}

/** Sorts by any field, whether or not the view shows it. */
export function FolderListSortMenu({ compactIconOnly = false, isDefault = false, onChange, onFollowView, sort }: {
  compactIconOnly?: boolean;
  isDefault?: boolean;
  onChange: (sort: FolderListSortChoice) => void;
  onFollowView?: (() => void) | undefined;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  const label = folderListSortLabel(sort.key, t);
  const directions = folderListSortDirections(sort.key, t);
  const arrow = directions.length > 0 ? (sort.direction === 'asc' ? ' ↑' : ' ↓') : '';
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-label={isDefault ? `${t('desktop.folderList.view.sort')} ${label}` : t('desktop.sort.listBy', { label })}
          className={`inline-flex items-center justify-center gap-1.5 font-medium transition-colors ${
            isDefault
              ? 'h-7 rounded-sm px-1 text-[13px] text-foreground/78 hover:bg-[rgb(var(--role-ink-rgb)/0.05)] hover:text-foreground'
              : `h-8 rounded-md text-sm text-foreground/68 hover:bg-[rgb(var(--role-ink-rgb)/0.04)] hover:text-foreground ${compactIconOnly ? 'w-8' : 'px-2'}`
          }`}
          title={`${label}${arrow}`}
          type="button"
        >
          {isDefault ? null : <FolderListSortIcon />}
          {compactIconOnly ? null : <span>{label}{isDefault ? '' : arrow}</span>}
          {isDefault ? <FolderListChevronIcon /> : null}
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent
        align={isDefault ? 'start' : 'end'}
        className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[220px] overflow-y-auto"
        sideOffset={8}
      >
        <SortMenuItems onChange={onChange} onFollowView={onFollowView} sort={sort} />
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
