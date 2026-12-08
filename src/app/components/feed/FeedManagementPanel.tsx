import { MoreHorizontal } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

import { FEED_REFRESH_INTERVAL_CHOICES, type FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedSubscriptionPatch } from '../../../../lib/core/feed/feedSubscriptions';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import {
  AppDropdownMenu,
  AppDropdownMenuContent,
  AppDropdownMenuItem,
  AppDropdownMenuTrigger,
  AppIconButton,
  AppSwitch,
  requestAppConfirmation,
  requestAppTextInput,
  SETTINGS_SELECT_WIDTH_CLASS_NAME,
  settingsFieldClassName,
  SettingsRow,
  SettingsSection
} from '../../../shared/ui';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { formatFeedDate } from './FeedArticleReader';
import { feedSubscriptionStatus, formatFeedInterval } from './feedManagementModel';
import { FeedOpmlSection } from './FeedOpmlSection';
import { notifyFeedDataChanged } from './feedViewStore';

/** Subscription management: automatic fetching, OPML and each subscription's settings. */
export function FeedManagementPanel({ subscriptions }: { subscriptions: FeedSubscription[] }) {
  const { t } = useLocalization();
  const settings = useFeedFetchSettings();
  return (
    <div className="min-h-0 overflow-y-auto" data-testid="feed-management">
      <div className="mx-auto max-w-[880px] py-6">
        <h2 className="px-settings-panel-x pb-6 text-ui-xl font-medium">{t('desktop.feed.manage')}</h2>
        {settings.value ? <FeedFetchSettingsSection onChange={settings.save} value={settings.value} /> : null}
        <FeedOpmlSection subscriptions={subscriptions} />
        <SettingsSection title={t('desktop.feed.manageSubscriptions')}>
          {subscriptions.length === 0 ? (
            <p className="px-settings-panel-x text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>
          ) : subscriptions.map((subscription) => (
            <FeedSubscriptionRow defaultInterval={settings.value?.intervalMinutes ?? null} key={subscription.id} subscription={subscription} />
          ))}
        </SettingsSection>
      </div>
    </div>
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

function FeedFetchSettingsSection({ onChange, value }: { onChange: (next: FeedFetchSettings) => void; value: FeedFetchSettings }) {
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
    </SettingsSection>
  );
}

async function patchSubscription(id: string, patch: FeedSubscriptionPatch) {
  await getFeedRepository()!.updateSubscription(id, patch);
  notifyFeedDataChanged();
}

function useFeedSubscriptionActions(subscription: FeedSubscription) {
  const { t } = useLocalization();
  const fail = (error: unknown) => showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
  const rename = async () => {
    const title = await requestAppTextInput({ defaultValue: subscription.title, inputLabel: t('desktop.feed.renameLabel'), title: t('desktop.feed.rename') });
    if (title?.trim()) await patchSubscription(subscription.id, { title }).catch(fail);
  };
  const moveToGroup = async () => {
    const groupName = await requestAppTextInput({
      defaultValue: subscription.groupName ?? '',
      description: t('desktop.feed.groupDescription'),
      inputLabel: t('desktop.feed.groupLabel'),
      title: t('desktop.feed.moveToGroup')
    });
    if (groupName !== null) await patchSubscription(subscription.id, { groupName }).catch(fail);
  };
  const retry = async () => {
    try {
      const [result] = await getFeedRepository()!.refreshSources([subscription.id]);
      notifyFeedDataChanged();
      if (result?.error) fail(new Error(result.error));
      else showAppRuntimeNotice(t('desktop.feed.refreshed', { count: result?.inserted ?? 0 }), 'success');
    } catch (error) {
      fail(error);
    }
  };
  const unsubscribe = async () => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.feed.unsubscribe'),
      description: t('desktop.feed.unsubscribeDescription'),
      title: t('desktop.feed.unsubscribeTitle', { title: subscription.title })
    });
    if (!confirmed) return;
    await getFeedRepository()!.removeSubscription(subscription.id).then(notifyFeedDataChanged).catch(fail);
  };
  return { fail, moveToGroup, rename, retry, unsubscribe };
}

function FeedSubscriptionRow({ defaultInterval, subscription }: { defaultInterval: number | null; subscription: FeedSubscription }) {
  const { locale, t } = useLocalization();
  const status = feedSubscriptionStatus(subscription);
  const { fail, moveToGroup, rename, retry, unsubscribe } = useFeedSubscriptionActions(subscription);
  return (
    <SettingsRow
      controlLayout="inline"
      data-feed-subscription={subscription.id}
      description={(
        <>
          <span className="block truncate">{[subscription.groupName, subscription.feedUrl].filter(Boolean).join(' · ')}</span>
          {status.kind === 'failing' ? (
            <span className="block text-destructive" data-feed-status="failing">{t('desktop.feed.sourceFailing', { message: status.message })}</span>
          ) : (
            <span className="block">{status.lastSuccessAt ? t('desktop.feed.lastFetched', { date: formatFeedDate(status.lastSuccessAt, locale) }) : t('desktop.feed.neverFetched')}</span>
          )}
        </>
      )}
      title={subscription.title}
    >
      <div className="flex shrink-0 items-center gap-1">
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
            <AppDropdownMenuItem onSelect={() => void unsubscribe()}>{t('desktop.feed.unsubscribe')}</AppDropdownMenuItem>
          </AppDropdownMenuContent>
        </AppDropdownMenu>
      </div>
    </SettingsRow>
  );
}
