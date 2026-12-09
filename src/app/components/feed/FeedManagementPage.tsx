import { useEffect, useMemo, useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { AppButton, SettingsSection } from '../../../shared/ui';

import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FeedSubscriptionRow } from './FeedSubscriptionRow';
import { groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedTreeContextMenu, type FeedTreeMenuState } from './FeedTreeContextMenu';
import { useFeedFetchSettings } from './useFeedFetchSettings';
import { useFeedSubscriptions } from './useFeedViewModel';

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
  const settings = useFeedFetchSettings();
  const bufferView = useFeedBufferView();
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <div className="flex items-center justify-between gap-3 px-settings-panel-x pb-2 pt-6">
        <h2 className="text-ui-xl font-medium text-foreground">{t('desktop.feed.manage.title')}</h2>
        <AppButton onClick={onClose} variant="subtle">{t('desktop.feed.manage.close')}</AppButton>
      </div>
      <p className="px-settings-panel-x pb-2 text-ui-md text-foreground/64">{t('desktop.feed.manage.description')}</p>
      <SettingsSection>
        {subscriptions.length === 0 ? (
          <p className="px-settings-panel-x text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>
        ) : subscriptions.map((subscription) => (
          <FeedSubscriptionRow
            bufferView={bufferView}
            defaultInterval={settings.value?.intervalMinutes ?? null}
            key={subscription.id}
            onOpenMenu={(event, target) => {
              event.preventDefault();
              setMenu({ kind: 'source', left: event.clientX, subscription: target, top: event.clientY });
            }}
            subscription={subscription}
          />
        ))}
      </SettingsSection>
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </div>
  );
}
