import { ChevronDown } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { formatFeedDate } from './FeedArticleReader';
import { formatFeedLastPost } from './feedManagementModel';

/** Column layout shared by the table header and every row of the management page: name, posts, last post, opener. */
export const FEED_TABLE_COLUMNS = 'grid-cols-[minmax(0,1fr)_3.5rem_6rem_1rem]';

/** A fetch problem in a few quiet words after the name: plain secondary text, a muted red only when the address looks dead. */
function FeedFailureTag({ failure, message }: { failure: FeedFailureKind; message: string }) {
  const { t } = useLocalization();
  return (
    <span
      className={`shrink-0 text-ui-sm ${failure === 'longTerm' ? 'text-destructive/80' : 'text-foreground/50'}`}
      data-feed-failure={failure}
      title={t('desktop.feed.failure.detail', { message })}
    >
      {t(failure === 'longTerm' ? 'desktop.feed.manage.tag.longTerm' : 'desktop.feed.manage.tag.temporary')}
    </span>
  );
}

/**
 * One subscription as a single compact row: icon and name (with a problem tag only when fetching really
 * fails), post count, and when its newest post came out. Clicking opens the row; the shared row menu opens on right-click.
 */
export function FeedSubscriptionRow({ children, count, expanded, failure, latestAt, onOpenMenu, onToggle, subscription }: {
  /** The opened panel under the row. */
  children?: ReactNode;
  count: number;
  expanded: boolean;
  failure: FeedFailureKind | null;
  latestAt: string | null;
  onOpenMenu: (event: ReactMouseEvent<HTMLElement>, subscription: FeedSubscription) => void;
  onToggle: () => void;
  subscription: FeedSubscription;
}) {
  const { locale } = useLocalization();
  const lastPost = formatFeedLastPost(latestAt, locale, Date.now());
  return (
    <div className="group border-b border-foreground/[0.06]" data-feed-subscription-row={subscription.id} onContextMenu={(event) => onOpenMenu(event, subscription)}>
      <button
        aria-expanded={expanded}
        className={`grid h-10 w-full items-center gap-3 px-2 text-left text-ui-md transition-colors hover:bg-foreground/[0.03] ${expanded ? 'bg-foreground/[0.03]' : ''} ${FEED_TABLE_COLUMNS}`}
        data-feed-subscription={subscription.id}
        onClick={onToggle}
        type="button"
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded bg-foreground/[0.06]" title={subscription.feedUrl}>
            <FeedSourceAvatar feedUrl={subscription.feedUrl} iconData={subscription.iconData ?? null} title={subscription.title} />
          </span>
          <span className="truncate">{subscription.title}</span>
          {failure && subscription.lastError ? <FeedFailureTag failure={failure} message={subscription.lastError} /> : null}
        </span>
        <span className="text-right tabular-nums text-foreground/60">{count}</span>
        <span className="truncate text-right text-ui-sm text-foreground/50" data-feed-last-post={latestAt ?? ''} title={latestAt ? formatFeedDate(latestAt, locale) : undefined}>{lastPost}</span>
        <ChevronDown aria-hidden="true" className={`transition-transform ${expanded ? 'rotate-180 text-foreground/60' : 'text-foreground/0 group-hover:text-foreground/45'}`} size={14} strokeWidth={1.9} />
      </button>
      {children}
    </div>
  );
}
