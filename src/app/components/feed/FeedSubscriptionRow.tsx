import { MoreHorizontal } from 'lucide-react';
import { type MouseEvent as ReactMouseEvent } from 'react';

import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import { FEED_REFRESH_INTERVAL_CHOICES } from '../../../../lib/core/feed/feedSchedule';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { AppIconButton, AppSwitch, SETTINGS_SELECT_WIDTH_CLASS_NAME, settingsFieldClassName, SettingsRow } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { FeedGapNote } from './FeedGapNote';
import { feedBufferCannotFetch, feedSubscriptionStatus, formatFeedInterval } from './feedManagementModel';
import { patchSubscription, useFeedSubscriptionActions } from './feedSubscriptionActions';

/** Address, fetch status and the notes that only some subscriptions carry. */
export function FeedSubscriptionDescription({ bufferView, failure = null, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  failure?: FeedFailureKind | null;
  subscription: FeedSubscription;
}) {
  const { locale, t } = useLocalization();
  const status = feedSubscriptionStatus(subscription);
  const bufferEnabled = bufferView?.enabled === true;
  return (
    <>
      <span className="block truncate">{[subscription.groupName, subscription.feedUrl].filter(Boolean).join(' · ')}</span>
      {status.kind === 'failing' ? (
        <span
          className={failure === 'longTerm' ? 'block text-destructive' : 'block'}
          data-feed-failure={failure ?? 'temporary'}
          data-feed-status="failing"
        >
          {failure === 'longTerm' ? t('desktop.feed.failure.longTerm') : t('desktop.feed.failure.temporary')}
          {' '}
          {t('desktop.feed.failure.detail', { message: status.message })}
        </span>
      ) : (
        <span className="block">{status.lastSuccessAt ? t('desktop.feed.lastFetched', { date: formatFeedDate(status.lastSuccessAt, locale) }) : t('desktop.feed.neverFetched')}</span>
      )}
      {bufferEnabled && subscription.localOnly ? (
        <span className="block" data-feed-status="local-only">{t('desktop.feed.buffer.localOnlyStatus')}</span>
      ) : null}
      {feedBufferCannotFetch(subscription, bufferView) ? <FeedBufferCannotFetchNote subscription={subscription} /> : null}
      {subscription.autoFullTextPaused ? (
        <span className="block text-destructive" data-feed-status="full-text-paused">{t('desktop.feed.fullText.paused')}</span>
      ) : null}
      {subscription.gap ? <FeedGapNote gap={subscription.gap} sourceId={subscription.id} /> : null}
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

/** One subscription on the management page: status, last fetch, refresh interval, full-text switch and the shared row menu (⋯ or right-click). */
export function FeedSubscriptionRow({ bufferView, defaultInterval, failure, onOpenMenu, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  defaultInterval: number | null;
  failure: FeedFailureKind | null;
  onOpenMenu: (event: ReactMouseEvent<HTMLElement>, subscription: FeedSubscription) => void;
  subscription: FeedSubscription;
}) {
  const { t } = useLocalization();
  const { fail } = useFeedSubscriptionActions(subscription);
  return (
    <div data-feed-subscription-row={subscription.id} onContextMenu={(event) => onOpenMenu(event, subscription)}>
      <SettingsRow
        controlLayout="inline"
        data-feed-subscription={subscription.id}
        description={<FeedSubscriptionDescription bufferView={bufferView} failure={failure} subscription={subscription} />}
        title={subscription.title}
      >
        <div className="flex shrink-0 items-center gap-1">
          <label className="mr-1 flex items-center gap-1.5 text-ui-sm text-foreground/60">
            <span>{t('desktop.feed.fullText.auto')}</span>
            <AppSwitch
              aria-label={t('desktop.feed.fullText.autoFor', { title: subscription.title })}
              checked={subscription.autoFullText}
              data-testid="feed-auto-full-text"
              onCheckedChange={(autoFullText) => void patchSubscription(subscription.id, { autoFullText }).catch(fail)}
            />
          </label>
          <select
            aria-label={t('desktop.feed.sourceInterval', { title: subscription.title })}
            className={settingsFieldClassName(SETTINGS_SELECT_WIDTH_CLASS_NAME)}
            onChange={(event) => {
              const raw = event.target.value;
              void patchSubscription(subscription.id, { refreshIntervalMinutes: raw === '' ? null : Number(raw) }).catch(fail);
            }}
            value={subscription.refreshIntervalMinutes ?? ''}
          >
            <option value="">{t('desktop.feed.interval.default', { interval: defaultInterval === null ? '' : formatFeedInterval(t, defaultInterval) })}</option>
            {FEED_REFRESH_INTERVAL_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{formatFeedInterval(t, minutes)}</option>)}
          </select>
          <AppIconButton
            icon={<MoreHorizontal aria-hidden="true" size={15} strokeWidth={1.8} />}
            label={t('desktop.feed.moreActions', { title: subscription.title })}
            onClick={(event) => onOpenMenu(event, subscription)}
          />
        </div>
      </SettingsRow>
    </div>
  );
}
