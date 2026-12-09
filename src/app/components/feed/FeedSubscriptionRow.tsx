import { type MouseEvent as ReactMouseEvent } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppSwitch } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { FeedGapNote } from './FeedGapNote';
import { feedBufferCannotFetch, feedSubscriptionStatus, formatFeedInterval, formatFeedRelativeTime } from './feedManagementModel';
import { patchSubscription, useFeedSubscriptionActions } from './feedSubscriptionActions';

/** Address, fetch status and the notes that only some subscriptions carry. */
export function FeedSubscriptionDescription({ bufferView, compact = false, failure = null, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  /** The management table already shows the folder, address and last update; keep only the problems. */
  compact?: boolean;
  failure?: FeedFailureKind | null;
  subscription: FeedSubscription;
}) {
  const { locale, t } = useLocalization();
  const status = feedSubscriptionStatus(subscription);
  const bufferEnabled = bufferView?.enabled === true;
  return (
    <>
      {compact ? null : <span className="block truncate">{[subscription.groupName, subscription.feedUrl].filter(Boolean).join(' · ')}</span>}
      {status.kind === 'failing' ? (
        <span
          className={failure === 'longTerm' ? 'block text-destructive' : 'block'}
          data-feed-failure={failure ?? 'temporary'}
          data-feed-status="failing"
          title={compact ? t('desktop.feed.failure.detail', { message: status.message }) : undefined}
        >
          {failure === 'longTerm' ? t('desktop.feed.failure.longTerm') : t('desktop.feed.failure.temporary')}
          {compact ? null : ` ${t('desktop.feed.failure.detail', { message: status.message })}`}
        </span>
      ) : compact ? null : (
        <span className="block">{status.lastSuccessAt ? t('desktop.feed.lastFetched', { date: formatFeedDate(status.lastSuccessAt, locale) }) : t('desktop.feed.neverFetched')}</span>
      )}
      {bufferEnabled && subscription.localOnly ? (
        <span className="block" data-feed-status="local-only">{t('desktop.feed.buffer.localOnlyStatus')}</span>
      ) : null}
      {feedBufferCannotFetch(subscription, bufferView) ? <FeedBufferCannotFetchNote subscription={subscription} /> : null}
      {subscription.autoFullTextPaused ? (
        <span className="block text-destructive" data-feed-status="full-text-paused">{t('desktop.feed.fullText.paused')}</span>
      ) : null}
      {subscription.gap && !compact ? <FeedGapNote gap={subscription.gap} sourceId={subscription.id} /> : null}
    </>
  );
}

/** The buffer keeps failing on a feed this computer fetches fine, with the one-click way to keep it here. */
function FeedBufferCannotFetchNote({ subscription }: { subscription: FeedSubscription }) {
  const { t } = useLocalization();
  const keepHere = () => patchSubscription(subscription.id, { localOnly: true })
    .catch((error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })));
  return (
    <span className="block text-destructive" data-feed-status="buffer-cannot-fetch">
      {t('desktop.feed.buffer.cannotFetch')}
      {' '}
      <button className="underline underline-offset-2 hover:text-foreground" onClick={() => void keepHere()} type="button">
        {t('desktop.feed.buffer.cannotFetchAction')}
      </button>
    </span>
  );
}

/** Column layout shared by the table header and every row of the management page. */
export const FEED_TABLE_COLUMNS = 'grid-cols-[minmax(0,1fr)_3.5rem_5rem_4.5rem_5.5rem]';

/** One subscription as a table row: name, folder, post count, full-text switch, own interval (only when set) and last update; the shared row menu opens on right-click. */
export function FeedSubscriptionRow({ bufferView, count, failure, onOpenMenu, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  count: number;
  failure: FeedFailureKind | null;
  onOpenMenu: (event: ReactMouseEvent<HTMLElement>, subscription: FeedSubscription) => void;
  subscription: FeedSubscription;
}) {
  const { locale, t } = useLocalization();
  const { fail } = useFeedSubscriptionActions(subscription);
  const updated = formatFeedRelativeTime(subscription.lastSuccessAt, locale, Date.now());
  const hasNotes = Boolean(subscription.lastError || subscription.autoFullTextPaused || subscription.gap || subscription.localOnly)
    || feedBufferCannotFetch(subscription, bufferView);
  return (
    <div
      className={`group px-3 hover:bg-foreground/[0.03] ${failure === 'longTerm' ? 'bg-destructive/[0.05]' : ''}`}
      data-feed-subscription-row={subscription.id}
      onContextMenu={(event) => onOpenMenu(event, subscription)}
    >
      <div className={`grid h-9 items-center gap-3 text-ui-md ${FEED_TABLE_COLUMNS}`} data-feed-subscription={subscription.id}>
        <span className="flex min-w-0 items-baseline gap-2 pl-5">
          <span className="flex min-w-0 max-w-[60%] shrink-0 items-center gap-2 self-center" title={subscription.feedUrl}>
            <FeedSourceAvatar feedUrl={subscription.feedUrl} iconData={subscription.iconData ?? null} title={subscription.title} />
            <span className="truncate">{subscription.title}</span>
          </span>
          {hasNotes ? (
            <span className="min-w-0 truncate text-ui-sm text-foreground/60 [&>span]:mr-2 [&>span]:inline">
              <FeedSubscriptionDescription bufferView={bufferView} compact failure={failure} subscription={subscription} />
            </span>
          ) : null}
        </span>
        <span className="text-right tabular-nums text-foreground/60">{count}</span>
        <span className="flex justify-center">
          <AppSwitch
            aria-label={t('desktop.feed.fullText.autoFor', { title: subscription.title })}
            checked={subscription.autoFullText}
            compact
            data-testid="feed-auto-full-text"
            onCheckedChange={(checked) => void patchSubscription(subscription.id, { autoFullText: checked }).catch(fail)}
          />
        </span>
        <span className="truncate text-ui-sm text-foreground/60" data-feed-interval={subscription.refreshIntervalMinutes ?? 'default'}>
          {subscription.refreshIntervalMinutes === null ? '' : formatFeedInterval(t, subscription.refreshIntervalMinutes)}
        </span>
        <span className="truncate text-ui-sm text-foreground/50">{updated || t('desktop.feed.neverFetched')}</span>
      </div>
    </div>
  );
}
