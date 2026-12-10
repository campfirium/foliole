import { useMemo, useRef, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';

import { FeedBatchActionBar } from './FeedBatchActionBar';
import { FeedGapAdvice } from './FeedGapNote';
import { FeedManagementHeader } from './FeedManagementHeader';
import { FeedOpmlSection } from './FeedOpmlSection';
import { FeedRemoteSourcesSection } from './FeedRemoteSourceRow';
import { refreshAllFeedSubscriptions } from './feedSubscriptionActions';
import { groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FeedSubscriptionForm } from './FeedSubscriptionForm';
import { FeedSubscriptionTable } from './FeedSubscriptionTable';
import { FeedTreeContextMenu, type FeedTreeMenuState } from './FeedTreeContextMenu';
import { useCloudFetchingView, useFeedItemStats } from './useFeedManagementData';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

function filterSubscriptions(subscriptions: FeedSubscription[], failing: Set<string>, onlyFailing: boolean, query: string) {
  const needle = query.trim().toLowerCase();
  return subscriptions.filter((subscription) => {
    if (onlyFailing && !failing.has(subscription.id)) return false;
    return !needle || [subscription.title, subscription.groupName ?? '', subscription.feedUrl].some((text) => text.toLowerCase().includes(needle));
  });
}

function useManagementActions() {
  const { t } = useLocalization();
  const [refreshing, setRefreshing] = useState(false);
  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await refreshAllFeedSubscriptions(t);
    } finally {
      setRefreshing(false);
    }
  };
  return { refreshAll, refreshing };
}

function FeedManagementToolbar({ actions, failingCount, onChangeOnlyFailing, onClose, onlyFailing, onOpenSettings, onQuery, onReadyImport, query, subscriptions }: {
  actions: ReturnType<typeof useManagementActions>;
  failingCount: number;
  onChangeOnlyFailing: (onlyFailing: boolean) => void;
  onClose: () => void;
  onlyFailing: boolean;
  onOpenSettings?: (() => void) | undefined;
  onQuery: (query: string) => void;
  onReadyImport: (trigger: () => void) => void;
  query: string;
  subscriptions: FeedSubscription[];
}) {
  return (
    <FeedOpmlSection
      renderToolbar={(opml) => {
        onReadyImport(opml.triggerImport);
        return (
          <FeedManagementHeader
            count={subscriptions.length}
            failingCount={failingCount}
            onChangeOnlyFailing={onChangeOnlyFailing}
            onClose={onClose}
            onOpenSettings={onOpenSettings}
            onlyFailing={onlyFailing}
            onQuery={onQuery}
            onRefreshAll={() => void actions.refreshAll()}
            opml={opml}
            query={query}
            refreshing={actions.refreshing}
          />
        );
      }}
      subscriptions={subscriptions}
    />
  );
}

function useFeedSelection(subscriptions: FeedSubscription[]) {
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const validSelected = useMemo(() => {
    const valid = new Set(subscriptions.map((subscription) => subscription.id));
    return new Set([...selectedIds].filter((id) => valid.has(id)));
  }, [selectedIds, subscriptions]);
  const toggleIds = (ids: readonly string[]) => setSelectedIds((current) => {
    const next = new Set(current);
    const allChecked = ids.length > 0 && ids.every((id) => next.has(id));
    for (const id of ids) {
      if (allChecked) next.delete(id);
      else next.add(id);
    }
    return next;
  });
  return { clear: () => setSelectedIds(new Set()), selectedIds: validSelected, toggleIds };
}

/** The subscription management page, shown in the document column: a narrow, compact list with row hover actions and an edit dialog. */
export function FeedManagementPage({ onClose, onOpenSettings }: { onClose: () => void; onOpenSettings?: (() => void) | undefined }) {
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const triggerOpmlImportRef = useRef<(() => void) | null>(null);
  const cloudFetchingView = useCloudFetchingView();
  const stats = useFeedItemStats();
  const actions = useManagementActions();
  const selection = useFeedSelection(subscriptions);
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const [query, setQuery] = useState('');
  const [onlyFailing, setOnlyFailing] = useState(false);
  const everyFeedFailing = isEveryFeedFailing(subscriptions);
  const now = Date.now();
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  const failingIds = new Set(subscriptions.filter((subscription) => classifyFeedFailure(subscription, { everyFeedFailing, now }) !== null).map((subscription) => subscription.id));
  const visible = filterSubscriptions(subscriptions, failingIds, onlyFailing, query);
  // Batch actions act only on checked rows the search or failing filter still shows.
  const visibleSelectedIds = visible.filter((subscription) => selection.selectedIds.has(subscription.id)).map((subscription) => subscription.id);
  const editingFailure = editing ? classifyFeedFailure(editing, { everyFeedFailing, now }) : null;
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <FeedManagementToolbar
        actions={actions}
        failingCount={failingIds.size}
        onChangeOnlyFailing={setOnlyFailing}
        onClose={onClose}
        onlyFailing={onlyFailing}
        onOpenSettings={onOpenSettings}
        onQuery={setQuery}
        onReadyImport={(trigger) => { triggerOpmlImportRef.current = trigger; }}
        query={query}
        subscriptions={subscriptions}
      />
      <div className="mx-auto w-full max-w-[820px] px-4 pb-8 pt-3 sm:px-6" data-testid="feed-management-body">
        <FeedSubscriptionForm />
        <FeedGapAdvice bufferEnabled={cloudFetchingView?.enabled === true} subscriptions={subscriptions} />
        <FeedBatchActionBar onClear={selection.clear} selectedIds={visibleSelectedIds} />
        <FeedSubscriptionTable
          cloudFetchingView={cloudFetchingView}
          everyFeedFailing={everyFeedFailing}
          now={now}
          onEdit={setEditing}
          onOpenMenu={(event, target) => {
            event.preventDefault();
            setMenu({ kind: 'source', left: event.clientX, subscription: target, top: event.clientY });
          }}
          onToggleSelectIds={selection.toggleIds}
          selectedIds={selection.selectedIds}
          stats={stats}
          subscriptions={visible}
          total={subscriptions.length}
        />
        <FeedRemoteSourcesSection onImportOpml={() => triggerOpmlImportRef.current?.()} sources={remoteSources} />
      </div>
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog cloudFetchingView={cloudFetchingView} failure={editingFailure} groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </div>
  );
}
