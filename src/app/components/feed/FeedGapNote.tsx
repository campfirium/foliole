import type { FeedGapNotice } from '../../../../lib/core/feed/feedGaps';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { CLOUD_FETCHING_SWITCH_ID } from './CloudFetchingSection';
import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { feedGapAdviceSources, feedGapDays } from './feedManagementModel';
import { notifyFeedDataChanged } from './feedViewStore';

/** A gap between fetches that paging back did not fill, with a way to dismiss it. */
export function FeedGapNote({ gap, sourceId }: { gap: FeedGapNotice; sourceId: string }) {
  const { locale, t } = useLocalization();
  const days = feedGapDays(gap);
  const date = formatFeedDate(gap.detectedAt, locale);
  const dismiss = () => getFeedRepository()!.dismissGaps(sourceId).then(notifyFeedDataChanged)
    .catch((error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) })));
  return (
    <span className="block text-destructive" data-feed-status="gap">
      {days === null ? t('desktop.feed.gap.detail', { date }) : t('desktop.feed.gap.detailDays', { count: days, date })}
      {' '}
      <button className="underline underline-offset-2 hover:text-foreground" onClick={() => void dismiss()} type="button">
        {t('desktop.feed.gap.dismiss')}
      </button>
    </span>
  );
}

function showCloudFetchingSwitch() {
  const element = document.getElementById(CLOUD_FETCHING_SWITCH_ID);
  element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  element?.focus({ preventScroll: true });
}

/**
 * Top of the management page while gaps stay open: which subscriptions, how
 * often in the last 30 days, and the ways out. Gone once each is dismissed.
 */
export function FeedGapAdvice({ bufferEnabled, subscriptions }: { bufferEnabled: boolean; subscriptions: FeedSubscription[] }) {
  const { t } = useLocalization();
  const sources = feedGapAdviceSources(subscriptions);
  if (sources.length === 0) return null;
  return (
    <div className="mx-settings-panel-x mb-8 rounded-md border border-destructive/40 px-4 py-3 text-ui-md" data-testid="feed-gap-advice">
      <p className="font-medium">{t('desktop.feed.gap.adviceTitle')}</p>
      <p className="mt-1 text-foreground/72">{t('desktop.feed.gap.adviceDescription')}</p>
      <ul className="mt-2 list-disc pl-5 text-foreground/72">
        {sources.map((source) => (
          <li data-feed-gap-source={source.id} key={source.id}>
            {t(bufferEnabled && source.localOnly ? 'desktop.feed.gap.adviceSourceLocalOnly' : 'desktop.feed.gap.adviceSource', {
              count: source.gap!.recentCount, title: source.title
            })}
          </li>
        ))}
      </ul>
      <ul className="mt-2 list-disc pl-5">
        <li>{t('desktop.feed.gap.adviceKeepOn')}</li>
        <li>{t('desktop.feed.gap.adviceOtherComputer')}</li>
        <li>{t(bufferEnabled ? 'desktop.feed.gap.adviceCloudFetchingCheck' : 'desktop.feed.gap.adviceCloudFetching')}</li>
      </ul>
      {bufferEnabled ? null : (
        <AppButton className="mt-3" onClick={showCloudFetchingSwitch} variant="default">{t('desktop.feed.gap.adviceCloudFetchingAction')}</AppButton>
      )}
    </div>
  );
}
