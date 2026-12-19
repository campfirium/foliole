import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';

import { NodeListSearchOverlay, renderSearchLauncher } from '../../../features/nodes/components/NodeListSearchOverlay';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuSeparator,
  AppDropdownMenuTrigger,
  AppIconButton,
  AppToolbar,
  ToolbarActionGroup
} from '../../../shared/ui';
import { MoreOptionsIcon } from '../DocumentPanelHeaderIcons';

import type { FeedOpmlActions } from './FeedOpmlSection';

// The same header row and icon buttons as the Feed tree and list columns.
const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] overflow-hidden';
const ICON_BUTTON_CLASS_NAME = 'size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';

/** A quiet text switch between all subscriptions and those whose fetching fails; only offered while some fail. */
function FeedFailingFilter({ failingCount, onlyFailing, onChange }: { failingCount: number; onChange: (onlyFailing: boolean) => void; onlyFailing: boolean }) {
  const { t } = useLocalization();
  const className = (active: boolean) => `rounded-md px-2 py-1 text-ui-sm transition-colors ${active ? 'bg-foreground/[0.06] font-medium text-foreground' : 'text-foreground/55 hover:text-foreground'}`;
  return (
    <div className="ml-1 flex items-center gap-0.5 border-l border-foreground/[0.1] pl-2.5">
      <button aria-pressed={!onlyFailing} className={className(!onlyFailing)} data-testid="feed-filter-all" onClick={() => onChange(false)} type="button">
        {t('desktop.feed.manage.filterAll')}
      </button>
      <button aria-pressed={onlyFailing} className={className(onlyFailing)} data-testid="feed-filter-failing" onClick={() => onChange(true)} type="button">
        {t('desktop.feed.manage.failing', { count: failingCount })}
      </button>
    </div>
  );
}

/** Overflow menu holding Refresh all and OPML import/export with clear text labels. */
function FeedManagementMoreMenu({ count, onOpenSettings, onOpenWebPageRules, onRefreshAll, opml, refreshing }: {
  count: number;
  onOpenSettings?: (() => void) | undefined;
  onOpenWebPageRules?: (() => void) | undefined;
  onRefreshAll: () => void;
  opml: FeedOpmlActions;
  refreshing: boolean;
}) {
  const { t } = useLocalization();
  return (
    <AppDropdownMenu>
      <AppDropdownMenuTrigger asChild>
        <AppIconButton
          className={ICON_BUTTON_CLASS_NAME}
          data-testid="feed-manage-more"
          icon={<MoreOptionsIcon />}
          label={t('desktop.feed.manage.moreActions')}
        />
      </AppDropdownMenuTrigger>
      <AppDropdownMenuContent align="end" sideOffset={6}>
        <AppDropdownMenuItem data-testid="feed-manage-refresh-all" disabled={refreshing || count === 0} onSelect={onRefreshAll}>
          {t('desktop.feed.manage.refreshAll')}
        </AppDropdownMenuItem>
        <AppDropdownMenuSeparator />
        <AppDropdownMenuItem data-testid="feed-manage-import-opml" disabled={opml.importing} onSelect={opml.triggerImport}>
          {t('desktop.feed.opml.import')}
        </AppDropdownMenuItem>
        <AppDropdownMenuItem data-testid="feed-manage-export-opml" disabled={count === 0} onSelect={opml.exportFile}>
          {t('desktop.feed.opml.export')}
        </AppDropdownMenuItem>
        {onOpenSettings ? (
          <>
            <AppDropdownMenuSeparator />
            <AppDropdownMenuItem onSelect={onOpenSettings}>{t('desktop.feed.settingsEntry')}</AppDropdownMenuItem>
            {onOpenWebPageRules ? (
              <AppDropdownMenuItem onSelect={onOpenWebPageRules}>{t('settings.import.webRules.manageEntry')}</AppDropdownMenuItem>
            ) : null}
          </>
        ) : null}
      </AppDropdownMenuContent>
    </AppDropdownMenu>
  );
}

/** Management page header: back to the Feed on the left with the all/issues switch; search and a ⋯ menu on the right. */
export function FeedManagementHeader({ count, failingCount, onChangeOnlyFailing, onClose, onOpenSettings, onOpenWebPageRules, onlyFailing, onQuery, onRefreshAll, opml, query, refreshing }: {
  count: number;
  failingCount: number;
  onChangeOnlyFailing: (onlyFailing: boolean) => void;
  onClose: () => void;
  onlyFailing: boolean;
  onQuery: (query: string) => void;
  onOpenSettings?: (() => void) | undefined;
  onOpenWebPageRules?: (() => void) | undefined;
  onRefreshAll: () => void;
  opml: FeedOpmlActions;
  query: string;
  refreshing: boolean;
}) {
  const { t } = useLocalization();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <div className="mx-auto flex w-full max-w-[820px] items-center justify-between gap-2 px-4 sm:px-6">
        <div className="flex min-w-0 items-center">
          <button
            aria-label={t('desktop.feed.manage.close')}
            className="-ml-1.5 inline-flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-foreground/90 [font-size:var(--navigation-title-font-size)] [line-height:var(--navigation-title-line-height)] transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
            data-testid="feed-manage-close"
            onClick={onClose}
            type="button"
          >
            <ChevronLeft aria-hidden="true" className="shrink-0 text-foreground/60" size={15} strokeWidth={1.9} />
            <span className="truncate">{t('desktop.feed.manage.title')}</span>
            <span className="font-normal text-foreground/45">{count}</span>
          </button>
          {failingCount > 0 || onlyFailing ? <FeedFailingFilter failingCount={failingCount} onChange={onChangeOnlyFailing} onlyFailing={onlyFailing} /> : null}
        </div>
        <ToolbarActionGroup ariaLabel={t('desktop.feed.manage.title')}>
          {renderSearchLauncher(() => setSearchOpen(true))}
          <FeedManagementMoreMenu count={count} onOpenSettings={onOpenSettings} onOpenWebPageRules={onOpenWebPageRules} onRefreshAll={onRefreshAll} opml={opml} refreshing={refreshing} />
        </ToolbarActionGroup>
      </div>
      {searchOpen ? (
        <NodeListSearchOverlay
          onChangeSearchQuery={onQuery}
          onClose={() => {
            onQuery('');
            setSearchOpen(false);
          }}
          searchQuery={query}
        />
      ) : null}
    </AppToolbar>
  );
}
