import { useMemo, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { SettingsSection } from '../../../shared/ui';

import { FeedGapAdvice } from './FeedGapNote';
import { FeedManagementHeader } from './FeedManagementHeader';
import { FeedOpmlSection } from './FeedOpmlSection';
import { FeedRemoteSourceRow } from './FeedRemoteSourceRow';
import { groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FeedSubscriptionTable } from './FeedSubscriptionTable';
import { FeedTreeContextMenu, type FeedTreeMenuState } from './FeedTreeContextMenu';
import { useFeedBufferView, useFeedItemStats } from './useFeedManagementData';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

function filterSubscriptions(subscriptions: FeedSubscription[], failing: Set<string>, onlyFailing: boolean, query: string) {
  const needle = query.trim().toLowerCase();
  return subscriptions.filter((subscription) => {
    if (onlyFailing && !failing.has(subscription.id)) return false;
    return !needle || [subscription.title, subscription.groupName ?? '', subscription.feedUrl].some((text) => text.toLowerCase().includes(needle));
  });
}

function FeedRemoteSourcesSection() {
  const { t } = useLocalization();
  const remoteSources = useFeedRemoteSources();
  if (remoteSources.length === 0) return null;
  return (
    <SettingsSection description={t('desktop.feed.remoteSourcesDescription')} title={t('desktop.feed.remoteSources')}>
      {remoteSources.map((source) => <FeedRemoteSourceRow key={source.id} source={source} />)}
    </SettingsSection>
  );
}

/** The subscription management page, shown in the document column: a narrow, compact list where a row opens into its details and settings. */
export function FeedManagementPage({ onClose }: { onClose: () => void }) {
  const subscriptions = useFeedSubscriptions();
  const bufferView = useFeedBufferView();
  const stats = useFeedItemStats();
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [onlyFailing, setOnlyFailing] = useState(false);
  const everyFeedFailing = isEveryFeedFailing(subscriptions);
  const now = Date.now();
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  const failingIds = new Set(subscriptions.filter((subscription) => classifyFeedFailure(subscription, { everyFeedFailing, now }) !== null).map((subscription) => subscription.id));
  const visible = filterSubscriptions(subscriptions, failingIds, onlyFailing, query);
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <FeedOpmlSection
        renderToolbar={(opmlButtons) => (
          <FeedManagementHeader
            count={subscriptions.length}
            failingCount={failingIds.size}
            onChangeOnlyFailing={setOnlyFailing}
            onClose={onClose}
            onlyFailing={onlyFailing}
            onQuery={setQuery}
            opmlButtons={opmlButtons}
            query={query}
          />
        )}
        subscriptions={subscriptions}
      />
      <div className="mx-auto w-full max-w-[820px] px-4 pb-8 pt-3 sm:px-6" data-testid="feed-management-body">
        <FeedGapAdvice bufferEnabled={bufferView?.enabled === true} subscriptions={subscriptions} />
        <FeedSubscriptionTable
          bufferView={bufferView}
          everyFeedFailing={everyFeedFailing}
          expandedId={expandedId}
          groupNames={groupNames}
          now={now}
          onOpenMenu={(event, target) => {
            event.preventDefault();
            setMenu({ kind: 'source', left: event.clientX, subscription: target, top: event.clientY });
          }}
          onToggle={(id) => setExpandedId((current) => (current === id ? null : id))}
          stats={stats}
          subscriptions={visible}
          total={subscriptions.length}
        />
        <FeedRemoteSourcesSection />
      </div>
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </div>
  );
}
