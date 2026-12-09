import { useEffect, useMemo, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, SettingsSection } from '../../../shared/ui';

import { FeedGapAdvice } from './FeedGapNote';
import { FeedOpmlSection } from './FeedOpmlSection';
import { FeedRemoteSourceRow } from './FeedRemoteSourceRow';
import { groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FeedSubscriptionRow } from './FeedSubscriptionRow';
import { FeedTreeContextMenu, type FeedTreeMenuState } from './FeedTreeContextMenu';
import { useFeedFetchSettings } from './useFeedFetchSettings';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

function useFeedBufferView() {
  const [view, setView] = useState<FeedBufferSettingsView | null>(null);
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.loadBufferSettings().then((next) => {
      if (active) setView(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);
  return view;
}

/** The subscription management page, shown in the document column: every subscription with its status, last fetch, interval and full-text policy. */
export function FeedManagementPage({ onClose }: { onClose: () => void }) {
  const { t } = useLocalization();
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const settings = useFeedFetchSettings();
  const bufferView = useFeedBufferView();
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const everyFeedFailing = isEveryFeedFailing(subscriptions);
  const now = Date.now();
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <div className="flex items-center justify-between gap-3 px-settings-panel-x pb-2 pt-6">
        <h2 className="text-ui-xl font-medium text-foreground">{t('desktop.feed.manage.title')}</h2>
        <AppButton onClick={onClose} variant="subtle">{t('desktop.feed.manage.close')}</AppButton>
      </div>
      <p className="px-settings-panel-x pb-2 text-ui-md text-foreground/64">{t('desktop.feed.manage.description')}</p>
      <FeedGapAdvice bufferEnabled={bufferView?.enabled === true} subscriptions={subscriptions} />
      <FeedOpmlSection subscriptions={subscriptions} />
      <SettingsSection title={t('desktop.feed.manageSubscriptions')}>
        {subscriptions.length === 0 ? (
          <p className="px-settings-panel-x text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>
        ) : subscriptions.map((subscription) => (
          <FeedSubscriptionRow
            bufferView={bufferView}
            defaultInterval={settings.value?.intervalMinutes ?? null}
            failure={classifyFeedFailure(subscription, { everyFeedFailing, now })}
            key={subscription.id}
            onOpenMenu={(event, target) => {
              event.preventDefault();
              setMenu({ kind: 'source', left: event.clientX, subscription: target, top: event.clientY });
            }}
            subscription={subscription}
          />
        ))}
      </SettingsSection>
      {remoteSources.length > 0 ? (
        <SettingsSection description={t('desktop.feed.remoteSourcesDescription')} title={t('desktop.feed.remoteSources')}>
          {remoteSources.map((source) => <FeedRemoteSourceRow key={source.id} source={source} />)}
        </SettingsSection>
      ) : null}
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </div>
  );
}
