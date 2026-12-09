import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import { FEED_REFRESH_INTERVAL_CHOICES, type FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import {
  AppButton,
  AppSwitch,
  requestAppConfirmation,
  SETTINGS_SELECT_WIDTH_CLASS_NAME,
  settingsFieldClassName,
  SettingsRow,
  SettingsSection
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { FeedBufferSection, useFeedBuffer } from './FeedBufferSection';
import { FeedGapAdvice } from './FeedGapNote';
import { FeedListDensityRow } from './FeedListDensityRow';
import { formatFeedInterval } from './feedManagementModel';
import { FeedOpmlSection } from './FeedOpmlSection';
import { setFeedRailUnreadDot, useFeedRailUnreadDot } from './feedRailUnreadDot';
import { FeedReadingPaddingRow } from './FeedReadingPaddingRow';
import { feedFetcherLabel } from './FeedSubscriptionColumn';
import { notifyFeedDataChanged, openFeedManagement } from './feedViewStore';
import { useFeedFetchSettings } from './useFeedFetchSettings';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

/** Settings → Feed: automatic fetching, the cloud buffer, OPML, each subscription and the ones other computers fetch. */
export function FeedSettingsSection(props: { onCloseSettings?: () => void; onOpenAppearance?: () => void } = {}) {
  const { t } = useLocalization();
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const settings = useFeedFetchSettings();
  const buffer = useFeedBuffer();
  const bufferEnabled = buffer.view?.enabled === true;
  return (
    <div data-testid="feed-settings">
      <div>
        <FeedGapAdvice bufferEnabled={bufferEnabled} subscriptions={subscriptions} />
        {props.onOpenAppearance ? (
          <SettingsSection>
            <SettingsRow
              controlLayout="inline"
              description={t('desktop.feed.appearance.description')}
              title={t('desktop.feed.appearance.title')}
            >
              <AppButton onClick={props.onOpenAppearance} variant="subtle">
                {t('desktop.feed.appearance.open')}
              </AppButton>
            </SettingsRow>
          </SettingsSection>
        ) : null}
        <FeedDisplaySettingsSection />
        {settings.value ? <FeedFetchSettingsSection onChange={settings.save} value={settings.value} /> : null}
        <FeedBufferSection buffer={buffer} />
        <FeedOpmlSection subscriptions={subscriptions} />
        <SettingsSection>
          <SettingsRow
            controlLayout="inline"
            description={t('desktop.feed.manage.inSettingsDescription')}
            title={t('desktop.feed.manage.inSettingsTitle')}
          >
            <AppButton
              onClick={() => {
                openFeedManagement();
                props.onCloseSettings?.();
              }}
              variant="subtle"
            >
              {t('desktop.feed.manage.open')}
            </AppButton>
          </SettingsRow>
        </SettingsSection>
        {remoteSources.length > 0 ? (
          <SettingsSection description={t('desktop.feed.remoteSourcesDescription')} title={t('desktop.feed.remoteSources')}>
            {remoteSources.map((source) => <FeedRemoteSourceRow key={source.id} source={source} />)}
          </SettingsSection>
        ) : null}
      </div>
    </div>
  );
}

/** A subscription another computer fetches: who fetches it, and taking it over while that computer is still in the group. */
function FeedRemoteSourceRow({ source }: { source: FeedRemoteSource }) {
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

/** How the Feed button in the left rail shows unread posts. */
function FeedDisplaySettingsSection() {
  const { t } = useLocalization();
  const railDot = useFeedRailUnreadDot();
  return (
    <SettingsSection title={t('desktop.feed.display.title')}>
      <FeedReadingPaddingRow />
      <FeedListDensityRow />
      <SettingsRow controlLayout="inline" description={t('desktop.feed.display.railDotDescription')} title={t('desktop.feed.display.railDot')}>
        <AppSwitch aria-label={t('desktop.feed.display.railDot')} checked={railDot} onCheckedChange={setFeedRailUnreadDot} />
      </SettingsRow>
    </SettingsSection>
  );
}

/** Automatic fetching and which addresses may be fetched at all. */
export function FeedFetchSettingsSection({ onChange, value }: { onChange: (next: FeedFetchSettings) => void; value: FeedFetchSettings }) {
  const { t } = useLocalization();
  return (
    <SettingsSection description={t('desktop.feed.fetch.description')} title={t('desktop.feed.fetch.title')}>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.onLaunchDescription')} title={t('desktop.feed.fetch.onLaunch')}>
        <AppSwitch
          aria-label={t('desktop.feed.fetch.onLaunch')}
          checked={value.refreshOnLaunch}
          onCheckedChange={(refreshOnLaunch) => onChange({ ...value, refreshOnLaunch })}
        />
      </SettingsRow>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.intervalDescription')} title={t('desktop.feed.fetch.interval')}>
        <select
          aria-label={t('desktop.feed.fetch.interval')}
          className={settingsFieldClassName(SETTINGS_SELECT_WIDTH_CLASS_NAME)}
          onChange={(event) => onChange({ ...value, intervalMinutes: Number(event.target.value) })}
          value={value.intervalMinutes}
        >
          {FEED_REFRESH_INTERVAL_CHOICES.map((minutes) => <option key={minutes} value={minutes}>{formatFeedInterval(t, minutes)}</option>)}
        </select>
      </SettingsRow>
      <SettingsRow controlLayout="inline" description={t('desktop.feed.fetch.allowLocalDescription')} title={t('desktop.feed.fetch.allowLocal')}>
        <AppSwitch
          aria-label={t('desktop.feed.fetch.allowLocal')}
          checked={value.allowPrivateNetwork}
          onCheckedChange={(allowPrivateNetwork) => onChange({ ...value, allowPrivateNetwork })}
        />
      </SettingsRow>
    </SettingsSection>
  );
}
