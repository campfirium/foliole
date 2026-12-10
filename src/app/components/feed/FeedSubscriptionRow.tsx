import { Pencil, RefreshCw, Trash2 } from 'lucide-react';
import type { MouseEvent as ReactMouseEvent } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { formatFeedDate } from './FeedArticleReader';
import { formatFeedLastPost } from './feedManagementModel';
import { useFeedSubscriptionActions } from './feedSubscriptionActions';

/** Column layout shared by the table header and every row: checkbox, name, posts, last post (swaps to row actions on hover). */
export const FEED_TABLE_COLUMNS = 'grid-cols-[1.5rem_minmax(0,1fr)_3.5rem_6.5rem]';
const ROW_MAIN_COLUMNS = 'col-span-2 grid h-full min-w-0 grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-3 text-left';
const ACTION_BUTTON = 'flex size-7 items-center justify-center rounded-md text-foreground/55 transition-colors hover:bg-foreground/[0.06] hover:text-foreground';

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

function FeedRowHoverActions({ id, onEdit, onRefresh, onUnsubscribe }: {
  id: string;
  onEdit: () => void;
  onRefresh: () => void;
  onUnsubscribe: () => void;
}) {
  const { t } = useLocalization();
  return (
    <div className="hidden items-center justify-end gap-0.5 group-hover:flex group-focus-within:flex">
      <button aria-label={t('desktop.feed.refreshNow')} className={ACTION_BUTTON} data-feed-row-refresh={id} onClick={onRefresh} title={t('desktop.feed.refreshNow')} type="button">
        <RefreshCw size={14} strokeWidth={1.9} />
      </button>
      <button aria-label={t('desktop.feed.edit')} className={ACTION_BUTTON} data-feed-row-edit={id} onClick={onEdit} title={t('desktop.feed.edit')} type="button">
        <Pencil size={14} strokeWidth={1.9} />
      </button>
      <button aria-label={t('desktop.feed.unsubscribe')} className={`${ACTION_BUTTON} hover:text-destructive`} data-feed-row-unsubscribe={id} onClick={onUnsubscribe} title={t('desktop.feed.unsubscribe')} type="button">
        <Trash2 size={14} strokeWidth={1.9} />
      </button>
    </div>
  );
}

/**
 * One subscription as a single compact row: checkbox, icon and name (with a problem tag only when fetching really
 * fails), post count, and when its newest post came out (swapping to refresh/edit/unsubscribe icons on hover).
 */
export function FeedSubscriptionRow({ count, failure, latestAt, onEdit, onOpenMenu, onToggleSelect, selected, selectionActive, subscription }: {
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
      <label className="flex size-6 cursor-pointer items-center justify-center">
        <input
          aria-label={t('desktop.feed.manage.selectRow', { title: subscription.title })}
          checked={selected}
          className={`size-3.5 cursor-pointer rounded accent-foreground ${selected || selectionActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-70 focus-visible:opacity-100'}`}
          data-feed-select={subscription.id}
          onChange={onToggleSelect}
          type="checkbox"
        />
      </label>
      <button className={ROW_MAIN_COLUMNS} data-feed-row-open={subscription.id} onClick={onEdit} type="button">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-5 shrink-0 items-center justify-center rounded bg-foreground/[0.06]" title={subscription.feedUrl}>
            <FeedSourceAvatar feedUrl={subscription.feedUrl} iconData={subscription.iconData ?? null} title={subscription.title} />
          </span>
          <span className="truncate">{subscription.title}</span>
          {failure && subscription.lastError ? <FeedFailureTag failure={failure} message={subscription.lastError} /> : null}
        </span>
        <span className="text-right tabular-nums text-foreground/60">{count}</span>
      </button>
      <div className="flex items-center justify-end">
        <span
          className="truncate text-right text-ui-sm text-foreground/50 group-hover:hidden group-focus-within:hidden"
          data-feed-last-post={latestAt ?? ''}
          title={latestAt ? formatFeedDate(latestAt, locale) : undefined}
        >
          {lastPost}
        </span>
        <FeedRowHoverActions
          id={subscription.id}
          onEdit={onEdit}
          onRefresh={() => void actions.retry()}
          onUnsubscribe={() => void actions.unsubscribe()}
        />
      </div>
    </div>
  );
}
