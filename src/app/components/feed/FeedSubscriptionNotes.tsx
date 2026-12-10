import type { FeedFailureKind } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { FeedGapNote } from './FeedGapNote';
import { feedBufferCannotFetch, feedSubscriptionStatus } from './feedManagementModel';
import { patchSubscription } from './feedSubscriptionActions';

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

/** How the last fetch went, with the notes only some subscriptions carry: cloud fetching limits, paused full text and gaps. */
export function FeedSubscriptionNotes({ bufferView, failure = null, subscription }: {
  bufferView: FeedBufferSettingsView | null;
  failure?: FeedFailureKind | null;
  subscription: FeedSubscription;
}) {
  const { locale, t } = useLocalization();
  const status = feedSubscriptionStatus(subscription);
  const lastSuccess = subscription.lastSuccessAt ? formatFeedDate(subscription.lastSuccessAt, locale) : null;
  return (
    <>
      {status.kind === 'failing' ? (
        <span className={failure === 'longTerm' ? 'block text-destructive' : 'block'} data-feed-failure={failure ?? 'temporary'} data-feed-status="failing">
          {failure === 'longTerm' ? t('desktop.feed.failure.longTerm') : t('desktop.feed.failure.temporary')}
          {` ${t('desktop.feed.failure.detail', { message: status.message })}`}
          {lastSuccess ? ` · ${t('desktop.feed.manage.lastSuccess', { date: lastSuccess })}` : null}
        </span>
      ) : (
        <span className="block" data-feed-status="ok">
          {lastSuccess ? t('desktop.feed.manage.fetchOk', { date: lastSuccess }) : t('desktop.feed.neverFetched')}
        </span>
      )}
      {bufferView?.enabled === true && subscription.localOnly ? (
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
