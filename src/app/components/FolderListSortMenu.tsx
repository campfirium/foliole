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

/** Sorts by any field, whether or not the view shows it. */
export function FolderListSortMenu({ isDefault = false, onChange, onFollowView, sort }: {
  /** Sets the view's default sort instead of this folder's. */
  isDefault?: boolean;
  onChange: (sort: FolderListSortChoice) => void;
  /** Present once the folder has a sort of its own. */
  onFollowView?: (() => void) | undefined;
  sort: FolderListSortChoice;
}) {
  const t = useTranslation();
  const label = folderListSortLabel(sort.key, t);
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
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-label={isDefault ? `${t('desktop.folderList.view.sort')} ${label}` : t('desktop.sort.listBy', { label })}
          className="inline-flex h-8 items-center gap-2 bg-transparent px-0 text-sm font-medium text-foreground/72 transition-colors hover:text-foreground"
          type="button"
        >
          {isDefault ? null : <FolderListSortIcon />}
          <span>{label}</span>
          <FolderListChevronIcon />
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent
        align={isDefault ? 'start' : 'end'}
        className="app-scrollbar max-h-[var(--radix-dropdown-menu-content-available-height)] min-w-[220px] overflow-y-auto"
        sideOffset={8}
      >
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
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}
