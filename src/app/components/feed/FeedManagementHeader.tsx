import { AlertCircle, ChevronLeft } from 'lucide-react';
import { type ReactNode, useState } from 'react';

import { NodeListSearchOverlay, renderSearchLauncher } from '../../../features/nodes/components/NodeListSearchOverlay';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppToolbar, ToolbarActionGroup } from '../../../shared/ui';

// The same header row and icon buttons as the Feed tree and list columns.
const HEADER_CLASS_NAME = 'relative min-h-[var(--workspace-top-toolbar-height)] justify-between gap-2 overflow-hidden px-3';
const ICON_BUTTON_CLASS_NAME = 'size-8 text-foreground/70 hover:bg-foreground/[0.04] hover:text-foreground';

/** Management page header: back to the Feed on the left; search, problems filter and OPML import/export as icon buttons on the right. */
export function FeedManagementHeader({ count, failingCount, onClose, onlyFailing, onQuery, onToggleFailing, opmlButtons, query }: {
  count: number;
  failingCount: number;
  onClose: () => void;
  onlyFailing: boolean;
  onQuery: (query: string) => void;
  onToggleFailing: () => void;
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
      <span aria-hidden="true" className="min-w-0 flex-1" />
      <ToolbarActionGroup ariaLabel={t('desktop.feed.manage.title')}>
        {renderSearchLauncher(() => setSearchOpen(true))}
        {failingCount > 0 ? (
          <AppIconButton
            aria-pressed={onlyFailing}
            className={`${ICON_BUTTON_CLASS_NAME} aria-pressed:bg-foreground/[0.08] aria-pressed:text-foreground`}
            data-testid="feed-filter-failing"
            icon={<AlertCircle size={16} strokeWidth={1.9} />}
            label={t('desktop.feed.manage.failing', { count: failingCount })}
            onClick={onToggleFailing}
          />
        ) : null}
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
