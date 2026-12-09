import { ChevronDown, ChevronRight } from 'lucide-react';
import { type ComponentProps, useEffect, useMemo, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { SettingsSection } from '../../../shared/ui';

import { FeedGapAdvice } from './FeedGapNote';
import { FeedManagementHeader } from './FeedManagementHeader';
import { FeedOpmlSection } from './FeedOpmlSection';
import { FeedRemoteSourceRow } from './FeedRemoteSourceRow';
import { FEED_UNGROUPED_COLLAPSE_KEY, groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FEED_TABLE_COLUMNS, FeedSubscriptionRow } from './FeedSubscriptionRow';
import { FeedTreeContextMenu, type FeedTreeMenuState } from './FeedTreeContextMenu';
import { useFeedDataRevision } from './feedViewStore';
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

function useFeedItemCounts() {
  const revision = useFeedDataRevision();
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let active = true;
    void getFeedRepository()?.countItems().then((next) => {
      if (active) setCounts(next);
    }).catch(() => undefined);
    return () => {
      active = false;
    };
  }, [revision]);
  return counts;
}

function FeedGroupHeader({ count, name, onToggle, open }: { count: number; name: string; onToggle: () => void; open: boolean }) {
  return (
    <button
      aria-expanded={open}
      className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-ui-md text-foreground/85 hover:bg-foreground/[0.04]"
      data-feed-group={name}
      onClick={onToggle}
      type="button"
    >
      {open ? <ChevronDown aria-hidden="true" className="text-foreground/50" size={14} /> : <ChevronRight aria-hidden="true" className="text-foreground/50" size={14} />}
      <span>{name}</span>
      <span className="text-foreground/40">{count}</span>
    </button>
  );
}

function FeedSubscriptionTable({ bufferView, counts, everyFeedFailing, now, onOpenMenu, subscriptions, total }: {
  bufferView: FeedBufferSettingsView | null;
  counts: Record<string, number>;
  everyFeedFailing: boolean;
  now: number;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionRow>['onOpenMenu'];
  subscriptions: FeedSubscription[];
  total: number;
}) {
  const { t } = useLocalization();
  if (total === 0) return <p className="px-3 text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>;
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const { groups, ungrouped } = groupFeedSubscriptions(subscriptions);
  const sections = [
    ...groups.map((group) => ({ key: group.name, members: group.subscriptions, name: group.name })),
    ...(ungrouped.length > 0 ? [{ key: FEED_UNGROUPED_COLLAPSE_KEY, members: ungrouped, name: groups.length > 0 ? t('desktop.feed.ungrouped') : null }] : [])
  ];
  const toggle = (key: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  const columns = ['posts', 'fullText', 'interval', 'updated'] as const;
  return (
    <div>
      <div className={`grid items-center gap-3 px-3 pb-1 pt-2 text-ui-xs text-foreground/45 ${FEED_TABLE_COLUMNS}`}>
        <span>{t('desktop.feed.manage.column.name')}</span>
        {columns.map((column) => (
          <span className={column === 'posts' ? 'text-right' : column === 'fullText' ? 'text-center' : ''} key={column} title={column === 'fullText' ? t('desktop.feed.fullText.auto') : undefined}>{t(`desktop.feed.manage.column.${column}`)}</span>
        ))}
        <span />
      </div>
      {sections.map((section) => {
        const open = section.name === null || !collapsed.has(section.key);
        return (
          <div key={section.key}>
            {section.name === null ? null : <FeedGroupHeader count={section.members.length} name={section.name} onToggle={() => toggle(section.key)} open={open} />}
            {open ? section.members.map((subscription) => (
              <FeedSubscriptionRow
                bufferView={bufferView}
                count={counts[subscription.id] ?? 0}
                failure={classifyFeedFailure(subscription, { everyFeedFailing, now })}
                key={subscription.id}
                onOpenMenu={onOpenMenu}
                subscription={subscription}
              />
            )) : null}
          </div>
        );
      })}
    </div>
  );
}

/** The subscription management page, shown in the document column: every subscription as a table: folder, post count, full-text toggle, own interval, last update and problems. */
export function FeedManagementPage({ onClose }: { onClose: () => void }) {
  const { t } = useLocalization();
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const bufferView = useFeedBufferView();
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const everyFeedFailing = isEveryFeedFailing(subscriptions);
  const now = Date.now();
  const groupNames = useMemo(() => groupFeedSubscriptions(subscriptions).groups.map((group) => group.name), [subscriptions]);
  const [query, setQuery] = useState('');
  const [onlyFailing, setOnlyFailing] = useState(false);
  const counts = useFeedItemCounts();
  const failing = subscriptions.filter((subscription) => classifyFeedFailure(subscription, { everyFeedFailing, now }) !== null);
  const needle = query.trim().toLowerCase();
  const visible = subscriptions.filter((subscription) => {
    if (onlyFailing && !failing.includes(subscription)) return false;
    return !needle || [subscription.title, subscription.groupName ?? '', subscription.feedUrl].some((text) => text.toLowerCase().includes(needle));
  });
  return (
    <div className="app-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto" data-testid="feed-management">
      <FeedGapAdvice bufferEnabled={bufferView?.enabled === true} subscriptions={subscriptions} />
      <FeedOpmlSection
        renderToolbar={(opmlButtons) => (
          <FeedManagementHeader
            count={subscriptions.length}
            failingCount={failing.length}
            onClose={onClose}
            onlyFailing={onlyFailing}
            onQuery={setQuery}
            onToggleFailing={() => setOnlyFailing(!onlyFailing)}
            opmlButtons={opmlButtons}
            query={query}
          />
        )}
        subscriptions={subscriptions}
      />
      <FeedSubscriptionTable
        bufferView={bufferView}
        counts={counts}
        everyFeedFailing={everyFeedFailing}
        now={now}
        onOpenMenu={(event, target) => {
          event.preventDefault();
          setMenu({ kind: 'source', left: event.clientX, subscription: target, top: event.clientY });
        }}
        subscriptions={visible}
        total={subscriptions.length}
      />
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
