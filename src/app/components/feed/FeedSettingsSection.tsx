import { MoreHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import { FEED_REFRESH_INTERVAL_CHOICES, type FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import {
  AppButton,
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuTrigger,
  AppIconButton,
  AppSwitch,
  requestAppConfirmation,
  SETTINGS_SELECT_WIDTH_CLASS_NAME,
  settingsFieldClassName,
  SettingsRow,
  SettingsSection
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { FeedBufferSection, useFeedBuffer } from './FeedBufferSection';
import { FeedGapAdvice, FeedGapNote } from './FeedGapNote';
import { FeedListDensityRow } from './FeedListDensityRow';
import { feedBufferCannotFetch, feedSubscriptionStatus, formatFeedInterval } from './feedManagementModel';
import { FeedOpmlSection } from './FeedOpmlSection';
import { setFeedRailUnreadDot, useFeedRailUnreadDot } from './feedRailUnreadDot';
import { FeedReadingPaddingRow } from './FeedReadingPaddingRow';
import { patchSubscription, useFeedSubscriptionActions } from './feedSubscriptionActions';
import { feedFetcherLabel } from './FeedSubscriptionColumn';
import { notifyFeedDataChanged } from './feedViewStore';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

/** Settings → Feed: automatic fetching, the cloud buffer, OPML, each subscription and the ones other computers fetch. */
export function FeedSettingsSection(props: { onOpenAppearance?: () => void } = {}) {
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
        <SettingsSection title={t('desktop.feed.manageSubscriptions')}>
          {subscriptions.length === 0 ? (
            <p className="px-settings-panel-x text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>
          ) : subscriptions.map((subscription) => (
            <FeedSubscriptionRow bufferView={buffer.view} defaultInterval={settings.value?.intervalMinutes ?? null} key={subscription.id} subscription={subscription} />
          ))}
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

function useFeedFetchSettings() {
  const { t } = useLocalization();
  const [value, setValue] = useState<FeedFetchSettings | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadFetchSettings().then((next) => {
      if (active) setValue(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  const save = useCallback((next: FeedFetchSettings) => {
    setValue(next);
    void getFeedRepository()?.saveFetchSettings(next).then(setValue).catch((error: unknown) => {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
    });
  }, [t]);
  return { save, value };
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

/** Address, fetch status and the notes that only some subscriptions carry. */
export function FeedSubscriptionDescription({ bufferView, subscription }: { bufferView: FeedBufferSettingsView | null; subscription: FeedSubscription }) {
  const { locale, t } = useLocalization();
  const status = feedSubscriptionStatus(subscription);
  const bufferEnabled = bufferView?.enabled === true;
  return (
    <>
      <span className="block truncate">{[subscription.groupName, subscription.feedUrl].filter(Boolean).join(' · ')}</span>
      {status.kind === 'failing' ? (
        <span className="block text-destructive" data-feed-status="failing">{t('desktop.feed.sourceFailing', { message: status.message })}</span>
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

function FeedSubscriptionRow({ bufferView, defaultInterval, subscription }: { bufferView: FeedBufferSettingsView | null; defaultInterval: number | null; subscription: FeedSubscription }) {
  const { t } = useLocalization();
  const { fail, moveToGroup, rename, retry, unsubscribe } = useFeedSubscriptionActions(subscription);
  return (
    <SettingsRow
      controlLayout="inline"
      data-feed-subscription={subscription.id}
      description={<FeedSubscriptionDescription bufferView={bufferView} subscription={subscription} />}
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
        <AppDropdownMenu>
          <AppDropdownMenuTrigger asChild>
            <AppIconButton icon={<MoreHorizontal aria-hidden="true" size={15} strokeWidth={1.8} />} label={t('desktop.feed.moreActions', { title: subscription.title })} />
          </AppDropdownMenuTrigger>
          <AppDropdownMenuContent align="end">
            <AppDropdownMenuItem onSelect={() => void retry()}>{t('desktop.feed.refreshNow')}</AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void rename()}>{t('desktop.feed.rename')}</AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void moveToGroup()}>{t('desktop.feed.moveToGroup')}</AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void patchSubscription(subscription.id, { localOnly: !subscription.localOnly }).catch(fail)}>
              {subscription.localOnly ? t('desktop.feed.buffer.allowBuffer') : t('desktop.feed.buffer.localOnly')}
            </AppDropdownMenuItem>
            <AppDropdownMenuItem onSelect={() => void unsubscribe()}>{t('desktop.feed.unsubscribe')}</AppDropdownMenuItem>
          </AppDropdownMenuContent>
        </AppDropdownMenu>
      </div>
    </SettingsRow>
  );
}
