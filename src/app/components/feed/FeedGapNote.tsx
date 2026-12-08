import type { FeedGapNotice } from '../../../../lib/core/feed/feedGaps';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { feedGapDays } from './feedManagementModel';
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
