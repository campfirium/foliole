import { CheckCheck, ChevronLeft, ChevronsDownUp, ChevronsUpDown, Circle, CircleDot, Plus, RefreshCw } from 'lucide-react';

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
import { closeFeedView } from './feedViewStore';

// The same header row and icon buttons as the library's folder and topic columns; only the actions differ.
const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] justify-between gap-2 overflow-hidden px-3';
const ICON_BUTTON_CLASS_NAME = 'size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';

function FeedSubscriptionMenu({ onAdd, onManage }: { onAdd: () => void; onManage: () => void }) {
  const { t } = useLocalization();
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          icon={<Plus size={16} strokeWidth={1.9} />}
          label={t('desktop.feed.treeActions')}
        />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end">
        <AppDropdownMenuItem onSelect={onAdd}>{t('desktop.feed.add')}</AppDropdownMenuItem>
        <AppDropdownMenuItem onSelect={onManage}>{t('desktop.feed.manage.open')}</AppDropdownMenuItem>
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

export function FeedTreeHeader({
  hasCollapsibleGroups,
  hasCollapsedGroups,
  onAdd,
  onManage,
  onToggleAllGroups
}: {
  hasCollapsibleGroups: boolean;
  hasCollapsedGroups: boolean;
  onAdd: () => void;
  onManage: () => void;
  onToggleAllGroups: () => void;
}) {
  const { t } = useLocalization();
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <button
        aria-label={t('desktop.linkPanels.back')}
        className="inline-flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-foreground/90 [font-size:var(--navigation-title-font-size)] [line-height:var(--navigation-title-line-height)] transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
        data-testid="feed-back-button"
        onClick={() => closeFeedView()}
        type="button"
      >
        <ChevronLeft aria-hidden="true" className="shrink-0 text-foreground/60" size={15} strokeWidth={1.9} />
        <span className="truncate">{t('desktop.feed.title')}</span>
      </button>
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.treeActions')}>
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          disabled={!hasCollapsibleGroups}
          icon={hasCollapsedGroups
            ? <ChevronsUpDown size={16} strokeWidth={1.9} />
            : <ChevronsDownUp size={16} strokeWidth={1.9} />}
          label={hasCollapsedGroups ? t('desktop.nodeList.expandAll') : t('desktop.nodeList.collapseAll')}
          onClick={onToggleAllGroups}
        />
        <FeedSubscriptionMenu onAdd={onAdd} onManage={onManage} />
      </ToolbarActionGroup>
    </AppToolbar>
  );
}

/** List column header: search; refresh, newest/oldest sort, unread/all toggle, mark all read. */
export function FeedListHeader({ feed }: { feed: FeedModeValue }) {
  const { t } = useLocalization();
  const { model, searchOpen, setSearchOpen } = feed;
  const unreadOnly = model.filter === 'unread';
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <h2 className="sr-only">{t('desktop.feed.title')}</h2>
      {renderSearchLauncher(() => setSearchOpen(true))}
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.listActions')}>
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          disabled={model.busy}
          icon={<RefreshCw size={16} strokeWidth={1.9} />}
          label={t('desktop.feed.refresh')}
          onClick={() => void model.refresh()}
        />
        <WorkspaceContentSortControls
          onChangeSortDirection={model.setSortDirection}
          onChangeSortKey={() => undefined}
          options={[{ key: 'importedAt', label: t('desktop.feed.sort.published') }]}
          sortDirection={model.sortDirection}
          sortKey="importedAt"
        />
        <AppIconButton
          aria-pressed={unreadOnly}
          className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:text-foreground`}
          data-testid="feed-unread-toggle"
          icon={unreadOnly ? <CircleDot size={15} strokeWidth={1.9} /> : <Circle size={15} strokeWidth={1.9} />}
          label={unreadOnly ? t('desktop.feed.showAll') : t('desktop.feed.showUnreadOnly')}
          onClick={() => model.setFilter(unreadOnly ? 'all' : 'unread')}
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
