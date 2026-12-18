import {
  BUILT_IN_FOLDER_LIST_VIEW_IDS,
  type BuiltInFolderListViewId
} from '../../../lib/platform/folderListViewContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';
import { chooseFolderListView, useFolderListViewId } from '../../shared/platform/desktop/folderListViewStore';
import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuTrigger
} from '../../shared/ui';

const VIEW_LABELS: Record<BuiltInFolderListViewId, TranslationKey> = {
  cards: 'desktop.folderList.view.cards',
  list: 'desktop.folderList.view.list'
};
const VIEW_ICONS: Record<BuiltInFolderListViewId, string> = {
  cards: 'M2.5 2.5h4.4v4.4H2.5zM9.1 2.5h4.4v4.4H9.1zM2.5 9.1h4.4v4.4H2.5zM9.1 9.1h4.4v4.4H9.1z',
  list: 'M5.5 4H14M5.5 8H14M5.5 12H14M2.2 4h.1M2.2 8h.1M2.2 12h.1'
};

/** A view this version does not know shows as the list. */
export function useFolderListView(listId: string | undefined): BuiltInFolderListViewId {
  return useFolderListViewId(listId) === 'cards' ? 'cards' : 'list';
}

export function FolderListViewControls({ listId }: { listId: string }) {
  const t = useTranslation();
  const viewId = useFolderListView(listId);
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <button
          aria-label={t('desktop.folderList.view.current', { label: t(VIEW_LABELS[viewId]) })}
          className="inline-flex h-8 items-center gap-2 bg-transparent px-0 text-sm font-medium text-foreground/72 transition-colors hover:text-foreground"
          type="button"
        >
          <Icon path={VIEW_ICONS[viewId]} />
          <span>{t(VIEW_LABELS[viewId])}</span>
          <Icon path="m4.5 6.5 3.5 3.5 3.5-3.5" />
        </button>
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" sideOffset={8}>
        {BUILT_IN_FOLDER_LIST_VIEW_IDS.map((id) => (
          <AppDropdownMenuCheckItem checked={id === viewId} key={id} onSelect={() => chooseFolderListView(listId, id)}>
            {t(VIEW_LABELS[id])}
          </AppDropdownMenuCheckItem>
        ))}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

function Icon({ path }: { path: string }) {
  return (
    <svg aria-hidden="true" className="h-4 w-4 text-current" viewBox="0 0 16 16">
      <path d={path} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.1" />
    </svg>
  );
}
