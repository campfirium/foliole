import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, requestAppConfirmation, SettingsRow } from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { feedFetcherLabel } from './FeedSubscriptionColumn';
import { notifyFeedDataChanged } from './feedViewStore';

/** A subscription another computer fetches: who fetches it, and taking it over while that computer is still in the group. */
export function FeedRemoteSourceRow({ source }: { source: FeedRemoteSource }) {
  const { t } = useLocalization();
  const device = source.fetcherDeviceName ?? t('desktop.feed.fetchedByUnknown');
  const takeOver = async () => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.feed.takeOver'),
      description: t('desktop.feed.takeOverDescription', { device }),
      title: t('desktop.feed.takeOverTitle', { title: source.title })
    });
    if (!confirmed) return;
    try {
      await getFeedRepository()!.requestHandoff(source.id);
      notifyFeedDataChanged();
      showAppRuntimeNotice(t('desktop.feed.takeOverRequested', { device }), 'success');
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    }
  };
  return (
    <SettingsRow
      controlLayout="inline"
      data-feed-remote-source={source.id}
      description={(
        <>
          <span className="block truncate">{[source.groupName, feedFetcherLabel(t, source.fetcherDeviceName)].filter(Boolean).join(' · ')}</span>
          {source.fetcherGone ? <span className="block text-destructive" data-feed-status="fetcher-gone">{t('desktop.feed.fetcherGone', { device })}</span> : null}
        </>
      )}
      title={source.title}
    >
      {source.fetcherGone ? null : (
        <AppButton disabled={source.handoffRequested} onClick={() => void takeOver()} variant="subtle">
          {source.handoffRequested ? t('desktop.feed.takeOverPending') : t('desktop.feed.takeOver')}
        </AppButton>
      )}
    </SettingsRow>
  );
}
