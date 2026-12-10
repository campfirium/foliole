import { useMemo, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { SettingsSection } from '../../../shared/ui';

import { FeedAddSubscriptionPalette } from './FeedAddSubscriptionPalette';
import { FeedBatchActionBar } from './FeedBatchActionBar';
import { FeedGapAdvice } from './FeedGapNote';
import { FeedManagementHeader } from './FeedManagementHeader';
import { FeedOpmlSection } from './FeedOpmlSection';
import { FeedRemoteSourceRow } from './FeedRemoteSourceRow';
import { addFeedSubscriptionWithNotice, refreshAllFeedSubscriptions } from './feedSubscriptionActions';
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

function useManagementActions() {
  const { t } = useLocalization();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const add = async (url: string) => {
    setBusy(true);
    try {
      if (await addFeedSubscriptionWithNotice(url, t)) setAdding(false);
    } finally {
      setBusy(false);
    }
  };
  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await refreshAllFeedSubscriptions(t);
    } finally {
      setRefreshing(false);
    }
  };
  return { add, adding, busy, refreshAll, refreshing, setAdding };
}

function FeedManagementToolbar({ actions, failingCount, onChangeOnlyFailing, onClose, onlyFailing, onOpenSettings, onQuery, query, subscriptions }: {
  actions: ReturnType<typeof useManagementActions>;
  failingCount: number;
  onChangeOnlyFailing: (onlyFailing: boolean) => void;
  onClose: () => void;
  onlyFailing: boolean;
  onOpenSettings?: (() => void) | undefined;
  onQuery: (query: string) => void;
  query: string;
  subscriptions: FeedSubscription[];
}) {
  return (
    <FeedOpmlSection
      renderToolbar={(opml) => (
        <>
          <FeedManagementHeader
            count={subscriptions.length}
            failingCount={failingCount}
            onAdd={() => actions.setAdding(true)}
            onChangeOnlyFailing={onChangeOnlyFailing}
            onClose={onClose}
            onlyFailing={onlyFailing}
            onQuery={onQuery}
            onRefreshAll={() => void actions.refreshAll()}
            opml={opml}
            query={query}
            refreshing={actions.refreshing}
          />
          {actions.adding ? (
            <FeedAddSubscriptionPalette
              busy={actions.busy}
              onAdd={(url) => void actions.add(url)}
              onClose={() => actions.setAdding(false)}
              onImportOpml={() => { actions.setAdding(false); opml.triggerImport(); }}
              onOpenSettings={() => { actions.setAdding(false); onOpenSettings?.(); }}
            />
          ) : null}
        </>
      )}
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

/** The subscription management page, shown in the document column: a narrow, compact list where a row opens into its details and settings. */
export function FeedManagementPage({ onClose, onOpenSettings }: { onClose: () => void; onOpenSettings?: (() => void) | undefined }) {
  const subscriptions = useFeedSubscriptions();
  const bufferView = useFeedBufferView();
  const stats = useFeedItemStats();
  const actions = useManagementActions();
  const selection = useFeedSelection(subscriptions);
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
      <FeedManagementToolbar
        actions={actions}
        failingCount={failingIds.size}
        onChangeOnlyFailing={setOnlyFailing}
        onClose={onClose}
        onlyFailing={onlyFailing}
        onOpenSettings={onOpenSettings}
        onQuery={setQuery}
        query={query}
        subscriptions={subscriptions}
      />
      <div className="mx-auto w-full max-w-[820px] px-4 pb-8 pt-3 sm:px-6" data-testid="feed-management-body">
        <FeedGapAdvice bufferEnabled={bufferView?.enabled === true} subscriptions={subscriptions} />
        <FeedBatchActionBar onClear={selection.clear} selectedIds={[...selection.selectedIds]} />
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
          onToggleSelectIds={selection.toggleIds}
          selectedIds={selection.selectedIds}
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
