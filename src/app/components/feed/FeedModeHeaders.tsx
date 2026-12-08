import { CheckCheck, ListFilter, Plus, RefreshCw } from 'lucide-react';

import { NodeListSearchOverlay, renderSearchLauncher } from '../../../features/nodes/components/NodeListSearchOverlay';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuTrigger,
  AppIconButton,
  AppToolbar,
  ToolbarActionGroup
} from '../../../shared/ui';
import { WorkspaceContentSortControls } from '../WorkspaceContentSortControls';

import type { FeedModeValue } from './FeedModeContext';

// The same header row and icon buttons as the library's folder and topic columns; only the actions differ.
const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] justify-between gap-3 overflow-hidden px-4';
const ICON_BUTTON_CLASS_NAME = 'size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';

/** Folder column header: refresh every subscription; add one, or manage them (OPML import lives there). */
export function FeedTreeHeader({ feed, onAdd }: { feed: FeedModeValue; onAdd: () => void }) {
  const { t } = useLocalization();
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <h2 className="sr-only">{t('desktop.feed.subscriptions')}</h2>
      <span aria-hidden="true" className="size-8" />
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.treeActions')}>
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          disabled={feed.model.busy}
          icon={<RefreshCw size={16} strokeWidth={1.9} />}
          label={t('desktop.feed.refresh')}
          onClick={() => void feed.model.refresh()}
        />
        <AppDropdownMenu>
          <AppDropdownMenuTrigger asChild>
            <button
              aria-label={t('desktop.feed.add')}
              className="inline-flex size-8 items-center justify-center rounded-md bg-transparent text-foreground/70 transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
              type="button"
            >
              <Plus aria-hidden="true" size={16} strokeWidth={1.9} />
            </button>
          </AppDropdownMenuTrigger>
          <AppDropdownMenuContent align="end" className="min-w-[200px]" sideOffset={8}>
            <AppDropdownMenuItem onSelect={onAdd}>{t('desktop.feed.add')}</AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => feed.setManaging(true)}>{t('desktop.feed.manage')}</AppDropdownMenuItem>
          </AppDropdownMenuContent>
        </AppDropdownMenu>
      </ToolbarActionGroup>
    </AppToolbar>
  );
}

/** List column header: search, newest/oldest first, unread only or all, mark everything shown as read. */
export function FeedListHeader({ feed }: { feed: FeedModeValue }) {
  const { t } = useLocalization();
  const { model } = feed;
  const { searchOpen, setSearchOpen } = feed;
  const showingAll = model.filter === 'all';
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <h2 className="sr-only">{t('desktop.feed.title')}</h2>
      {renderSearchLauncher(() => setSearchOpen(true))}
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.listActions')}>
        <WorkspaceContentSortControls
          onChangeSortDirection={model.setSortDirection}
          onChangeSortKey={() => undefined}
          options={[{ key: 'importedAt', label: t('desktop.feed.sort.published') }]}
          sortDirection={model.sortDirection}
          sortKey="importedAt"
        />
        <AppIconButton
          aria-pressed={showingAll}
          className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-foreground`}
          icon={<ListFilter size={16} strokeWidth={1.9} />}
          label={showingAll ? t('desktop.feed.showUnreadOnly') : t('desktop.feed.showAll')}
          onClick={() => model.setFilter(showingAll ? 'unread' : 'all')}
        />
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          icon={<CheckCheck size={16} strokeWidth={1.9} />}
          label={t('desktop.feed.markAllRead')}
          onClick={() => void model.markAllRead()}
        />
      </ToolbarActionGroup>
      {searchOpen ? (
        <NodeListSearchOverlay
          onChangeSearchQuery={model.setQuery}
          onClose={() => {
            model.setQuery('');
            setSearchOpen(false);
          }}
          searchQuery={model.query}
        />
      ) : null}
    </AppToolbar>
  );
}
