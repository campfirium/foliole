import { ChevronLeft } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { NodeListSearchOverlay, renderSearchLauncher } from '../../../features/nodes/components/NodeListSearchOverlay';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppToolbar, ToolbarActionGroup } from '../../../shared/ui';

// The same header row and icon buttons as the Feed tree and list columns.
const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] justify-between gap-2 overflow-hidden px-3';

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

/** Management page header: back to the Feed on the left with the all/issues switch; search and OPML import/export on the right. */
export function FeedManagementHeader({ count, failingCount, onClose, onlyFailing, onQuery, onChangeOnlyFailing, opmlButtons, query }: {
  count: number;
  failingCount: number;
  onChangeOnlyFailing: (onlyFailing: boolean) => void;
  onClose: () => void;
  onlyFailing: boolean;
  onQuery: (query: string) => void;
  opmlButtons: ReactNode;
  query: string;
}) {
  const { t } = useLocalization();
  const [searchOpen, setSearchOpen] = useState(false);
  return (
    <AppToolbar as="header" className={HEADER_CLASS_NAME}>
      <button
        aria-label={t('desktop.feed.manage.close')}
        className="inline-flex h-8 min-w-0 items-center gap-1 rounded-md px-1.5 font-medium text-foreground/90 [font-size:var(--navigation-title-font-size)] [line-height:var(--navigation-title-line-height)] transition-colors hover:bg-foreground/[0.04] hover:text-foreground"
        data-testid="feed-manage-close"
        onClick={onClose}
        type="button"
      >
        <ChevronLeft aria-hidden="true" className="shrink-0 text-foreground/60" size={15} strokeWidth={1.9} />
        <span className="truncate">{t('desktop.feed.manage.title')}</span>
        <span className="font-normal text-foreground/45">{count}</span>
      </button>
      {failingCount > 0 || onlyFailing ? <FeedFailingFilter failingCount={failingCount} onChange={onChangeOnlyFailing} onlyFailing={onlyFailing} /> : null}
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.manage.title')}>
        {renderSearchLauncher(() => setSearchOpen(true))}
        {opmlButtons}
      </ToolbarActionGroup>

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
