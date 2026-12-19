import { type ComponentProps, useEffect, useMemo, useState } from 'react';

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
import { FeedTreeContextMenu, type FeedTreeMenuState, openFeedTreeMenu } from './FeedTreeContextMenu';
import { clearFeedRequestedSubscription, useFeedRequestedSubscriptionId } from './feedViewStore';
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

function FeedManagementBody({ cloudFetchingView, everyFeedFailing, now, onEdit, onImportOpml, onOpenMenu, selection, subscriptions, visible, visibleSelectedIds }: {
  cloudFetchingView: ReturnType<typeof useCloudFetchingView>;
  everyFeedFailing: boolean;
  now: number;
  onEdit: (subscription: FeedSubscription) => void;
  onImportOpml: () => void;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionTable>['onOpenMenu'];
  selection: ReturnType<typeof useFeedSelection>;
  subscriptions: FeedSubscription[];
  visible: FeedSubscription[];
  visibleSelectedIds: string[];
}) {
  const remoteSources = useFeedRemoteSources();
  const stats = useFeedItemStats();
  return (
    <>
      <FeedSubscriptionForm />
      <FeedGapAdvice bufferEnabled={cloudFetchingView?.enabled === true} subscriptions={subscriptions} />
      <FeedBatchActionBar onClear={selection.clear} selectedIds={visibleSelectedIds} />
      <FeedSubscriptionTable
        cloudFetchingView={cloudFetchingView}
        everyFeedFailing={everyFeedFailing}
        now={now}
        onEdit={onEdit}
        onOpenMenu={onOpenMenu}
        onToggleSelectIds={selection.toggleIds}
        selectedIds={selection.selectedIds}
        stats={stats}
        subscriptions={visible}
        total={subscriptions.length}
      />
      <FeedRemoteSourcesSection onImportOpml={onImportOpml} sources={remoteSources} />
    </>
  );
}

/** Opens the settings of the subscription the page was asked to show, once the list has it. */
function useRequestedSubscription(subscriptions: FeedSubscription[], onEdit: (subscription: FeedSubscription) => void) {
  const requestedId = useFeedRequestedSubscriptionId();
  useEffect(() => {
    const requested = requestedId && subscriptions.find((subscription) => subscription.id === requestedId);
    if (!requested) return;
    clearFeedRequestedSubscription();
    onEdit(requested);
  }, [onEdit, requestedId, subscriptions]);
}

/** The rows the search and the failing filter leave. */
function useVisibleSubscriptions(subscriptions: FeedSubscription[]) {
  const [query, setQuery] = useState('');
  const [onlyFailing, setOnlyFailing] = useState(false);
  const everyFeedFailing = isEveryFeedFailing(subscriptions);
  const now = Date.now();
  const failingIds = new Set(subscriptions.filter((subscription) => classifyFeedFailure(subscription, { everyFeedFailing, now }) !== null).map((subscription) => subscription.id));
  const visible = filterSubscriptions(subscriptions, failingIds, onlyFailing, query);
  return { everyFeedFailing, failingIds, now, onlyFailing, query, setOnlyFailing, setQuery, visible };
}

/** The subscription management page, shown in the document column: a narrow, compact list with row hover actions and an edit dialog. */
export function FeedManagementPage({ onClose, onOpenSettings, onOpenWebPageRules }: {
  onClose: () => void;
  onOpenSettings?: (() => void) | undefined;
  onOpenWebPageRules?: (() => void) | undefined;
}) {
  const subscriptions = useFeedSubscriptions();
  const cloudFetchingView = useCloudFetchingView();
  const actions = useManagementActions();
  const selection = useFeedSelection(subscriptions);
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  useRequestedSubscription(subscriptions, setEditing);
  const { everyFeedFailing, failingIds, now, onlyFailing, query, setOnlyFailing, setQuery, visible } = useVisibleSubscriptions(subscriptions);
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  // Batch actions act only on checked rows the search or failing filter still shows.
  const visibleSelectedIds = visible.filter((subscription) => selection.selectedIds.has(subscription.id)).map((subscription) => subscription.id);
  const editingFailure = editing ? classifyFeedFailure(editing, { everyFeedFailing, now }) : null;
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <FeedOpmlSection
        onViewIssues={() => { setQuery(''); setOnlyFailing(true); }}
        query={query}
        renderToolbar={(opml) => (
          <FeedManagementHeader
            count={subscriptions.length}
            failingCount={failingIds.size}
            onChangeOnlyFailing={setOnlyFailing}
            onClose={onClose}
            onOpenSettings={onOpenSettings}
            onOpenWebPageRules={onOpenWebPageRules}
            onlyFailing={onlyFailing}
            onQuery={setQuery}
            onRefreshAll={() => void actions.refreshAll()}
            opml={opml}
            query={query}
            refreshing={actions.refreshing}
          />
        )}
        subscriptions={subscriptions}
      >
        {(opml) => (
          <FeedManagementBody
            cloudFetchingView={cloudFetchingView}
            everyFeedFailing={everyFeedFailing}
            now={now}
            onEdit={setEditing}
            onImportOpml={opml.triggerImport}
            onOpenMenu={(event, target) => openFeedTreeMenu(event, { kind: 'source', subscription: target }, setMenu)}
            selection={selection}
            subscriptions={subscriptions}
            visible={visible}
            visibleSelectedIds={visibleSelectedIds}
          />
        )}
      </FeedOpmlSection>
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog cloudFetchingView={cloudFetchingView} failure={editingFailure} groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </div>
  );
}
