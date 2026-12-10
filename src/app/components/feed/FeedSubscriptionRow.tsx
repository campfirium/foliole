import { RefreshCw, Trash2 } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { formatFeedDate } from './FeedArticleReader';
import { FeedCheckbox } from './FeedCheckbox';
import { cloudFetchingCannotFetch, formatFeedInterval, formatFeedLastPost, formatFeedShortInterval } from './feedManagementModel';
import { useFeedSubscriptionActions } from './feedSubscriptionActions';

/** Column layout shared by the table header and every row: checkbox, name, posts, last post (swaps to row actions on hover). */
export const FEED_TABLE_COLUMNS = 'grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_6rem]';
const ROW_MAIN_COLUMNS = 'col-span-2 grid h-full min-w-0 grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-3 text-left';
const ACTION_BUTTON = 'flex size-7 items-center justify-center rounded-md text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground';
const OUTLINE_TAG = 'shrink-0 rounded border border-foreground/[0.16] px-1.5 py-0.5 font-mono text-[11px] leading-none text-foreground/55';

/** Short outline tags for non-default settings (Full, 15m, Local) and quiet localized notes for real problems. */
function FeedRowFlags({ cloudFetchingView, failure, subscription }: {
  cloudFetchingView: CloudFetchingSettingsView | null;
  failure: FeedFailureKind | null;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  const cloudBlocked = cloudFetchingCannotFetch(subscription, cloudFetchingView);
  const showLocal = cloudFetchingView?.enabled === true && subscription.localOnly;
  const hasInterval = subscription.refreshIntervalMinutes !== null;
  const showFull = subscription.autoFullText && !subscription.autoFullTextPaused;
  if (!showFull && !hasInterval && !showLocal && !subscription.autoFullTextPaused && !cloudBlocked && !(failure && subscription.lastError)) return null;
  return (
    <span className="flex shrink-0 items-center gap-1.5">
      {showFull ? <span className={OUTLINE_TAG} data-feed-badge="full" title={t('desktop.feed.fullText.auto')}>Full</span> : null}
      {hasInterval ? (
        <span className={OUTLINE_TAG} data-feed-badge="interval" title={formatFeedInterval(t, subscription.refreshIntervalMinutes!)}>
          {formatFeedShortInterval(subscription.refreshIntervalMinutes!)}
        </span>
      ) : null}
      {showLocal ? <span className={OUTLINE_TAG} data-feed-badge="local" title={t('desktop.feed.cloudFetching.localOnly')}>Local</span> : null}
      {subscription.autoFullTextPaused ? (
        <span className="shrink-0 text-ui-sm text-destructive/80" data-feed-status="full-text-paused" title={t('desktop.feed.fullText.paused')}>
          {t('desktop.feed.manage.tag.fullTextPaused')}
        </span>
      ) : null}
      {cloudBlocked ? (
        <span className="shrink-0 text-ui-sm text-destructive/80" data-feed-status="buffer-cannot-fetch" title={t('desktop.feed.cloudFetching.cannotFetch')}>
          {t('desktop.feed.manage.tag.cloudBlocked')}
        </span>
      ) : null}
      {failure && subscription.lastError ? (
        <span
          className={`shrink-0 text-ui-sm ${failure === 'longTerm' ? 'text-destructive/80' : 'text-foreground/50'}`}
          data-feed-failure={failure}
          title={t('desktop.feed.failure.detail', { message: subscription.lastError })}
        >
          {t(failure === 'longTerm' ? 'desktop.feed.manage.tag.longTerm' : 'desktop.feed.manage.tag.temporary')}
        </span>
      ) : null}
    </span>
  );
}

function FeedRowHoverActions({ id, onRefresh, onUnsubscribe }: {
  id: string;
  onRefresh: () => void;
  onUnsubscribe: () => void;
}) {
  const { t } = useLocalization();
  return (
    <div className="hidden items-center justify-end gap-0.5 group-hover:flex group-focus-within:flex">
      <button aria-label={t('desktop.feed.refreshNow')} className={ACTION_BUTTON} data-feed-row-refresh={id} onClick={onRefresh} title={t('desktop.feed.refreshNow')} type="button">
        <RefreshCw size={14} strokeWidth={1.9} />
      </button>
      <button aria-label={t('desktop.feed.unsubscribe')} className={`${ACTION_BUTTON} hover:text-destructive`} data-feed-row-unsubscribe={id} onClick={onUnsubscribe} title={t('desktop.feed.unsubscribe')} type="button">
        <Trash2 size={14} strokeWidth={1.9} />
      </button>
    </div>
  );
}

/**
 * One subscription as a single compact row: checkbox, icon and name (with outline tags for non-default settings and
 * plain text for real problems), post count, and short relative last-post time (swapping to hover actions).
 */
export function FeedSubscriptionRow({ cloudFetchingView, count, failure, latestAt, onEdit, onOpenMenu, onToggleSelect, selected, selectionActive, subscription }: {
  cloudFetchingView: CloudFetchingSettingsView | null;
  count: number;
  failure: FeedFailureKind | null;
  latestAt: string | null;
  onEdit: () => void;
  onOpenMenu: (event: ReactMouseEvent<HTMLElement>, subscription: FeedSubscription) => void;
  onToggleSelect: () => void;
  selected: boolean;
  selectionActive: boolean;
  subscription: FeedSubscription;
}) {
  const { locale, t } = useLocalization();
  const actions = useFeedSubscriptionActions(subscription);
  const lastPost = formatFeedLastPost(latestAt, locale, Date.now());
  return (
    <div
      className={`group grid h-10 w-full items-center gap-3 border-b border-foreground/[0.06] px-2 text-ui-md transition-colors ${selected ? 'bg-foreground/[0.06]' : 'hover:bg-foreground/[0.03]'} ${FEED_TABLE_COLUMNS}`}
      data-feed-subscription={subscription.id}
      data-feed-subscription-row={subscription.id}
      onContextMenu={(event) => onOpenMenu(event, subscription)}
    >
      <FeedCheckbox
        ariaLabel={t('desktop.feed.manage.selectRow', { title: subscription.title })}
        checked={selected}
        className={selected || selectionActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}
        dataFeedSelect={subscription.id}
        onChange={onToggleSelect}
      />
      <button className={ROW_MAIN_COLUMNS} data-feed-row-open={subscription.id} onClick={onEdit} type="button">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded bg-foreground/[0.06]" title={subscription.feedUrl}>
            <FeedSourceAvatar feedUrl={subscription.feedUrl} iconData={subscription.iconData ?? null} title={subscription.title} />
          </span>
          <span className="truncate">{subscription.title}</span>
          <FeedRowFlags cloudFetchingView={cloudFetchingView} failure={failure} subscription={subscription} />
        </span>
        <span className="text-right tabular-nums text-foreground/60">{count}</span>
      </button>
      <div className="flex items-center justify-end">
        <span
          className="truncate text-right tabular-nums text-ui-sm text-foreground/50 group-hover:hidden group-focus-within:hidden"
          data-feed-last-post={latestAt ?? ''}
          title={latestAt ? formatFeedDate(latestAt, locale) : undefined}
        >
          {lastPost}
        </span>
        <FeedRowHoverActions
          id={subscription.id}
          onRefresh={() => void actions.retry()}
          onUnsubscribe={() => void actions.unsubscribe()}
        />
      </div>
    </div>
  );
}
