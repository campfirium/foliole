import {
  BUILT_IN_FOLDER_LIST_VIEW_IDS,
  type BuiltInFolderListViewId
} from '../../../lib/platform/folderListViewContract';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import type { TranslationKey } from '../../shared/localization/translations';
import { chooseFolderListView } from '../../shared/platform/desktop/folderListViewStore';
import {
  AppDropdownMenu,
  AppDropdownMenuCheckItem,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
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

export function FolderListViewControls({ listId, onChoose, onEdit, viewId }: {
  listId: string;
  onChoose: () => void;
  /** Absent while the view is being edited or has nothing to edit. */
  onEdit?: (() => void) | undefined;
  viewId: BuiltInFolderListViewId;
}) {
  const t = useTranslation();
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
          <AppDropdownMenuCheckItem
            checked={id === viewId}
            key={id}
            onSelect={() => {
              if (id === viewId) return;
              onChoose();
              chooseFolderListView(listId, id);
            }}
          >
            {t(VIEW_LABELS[id])}
          </AppDropdownMenuCheckItem>
        ))}
        {onEdit ? (
          <>
            <AppDropdownMenuSeparator />
            <AppDropdownMenuItem onSelect={onEdit}>{t('desktop.folderList.view.edit')}</AppDropdownMenuItem>
          </>
        ) : null}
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
