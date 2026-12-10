import { ChevronDown, ChevronRight } from 'lucide-react';
import { type ComponentProps, useState } from 'react';

import { classifyFeedFailure } from '../../../../lib/core/feed/feedFailure';
import type { FeedSourceItemStats, FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedBufferSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { useLocalization } from '../../../shared/localization/LocalizationProvider';

import { FEED_UNGROUPED_COLLAPSE_KEY, groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { FeedSubscriptionDetails } from './FeedSubscriptionDetails';
import { FEED_TABLE_COLUMNS, FeedSubscriptionRow } from './FeedSubscriptionRow';

function FeedGroupHeader({ count, name, onToggle, open }: { count: number; name: string; onToggle: () => void; open: boolean }) {
  return (
    <button
      aria-expanded={open}
      className="flex w-full items-center gap-1.5 px-2 pb-1.5 pt-4 text-left text-ui-sm text-foreground/60 hover:text-foreground"
      data-feed-group={name}
      onClick={onToggle}
      type="button"
    >
      {open ? <ChevronDown aria-hidden="true" className="text-foreground/50" size={14} /> : <ChevronRight aria-hidden="true" className="text-foreground/50" size={14} />}
      <span className="font-medium">{name}</span>
      <span className="text-foreground/40">{count}</span>
    </button>
  );
}

function FeedTableSection({ bufferView, everyFeedFailing, expandedId, groupNames, members, name, now, onOpenMenu, onToggle, onToggleGroup, open, stats }: {
  bufferView: FeedBufferSettingsView | null;
  everyFeedFailing: boolean;
  expandedId: string | null;
  groupNames: readonly string[];
  members: FeedSubscription[];
  name: string | null;
  now: number;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionRow>['onOpenMenu'];
  onToggle: (id: string) => void;
  onToggleGroup: () => void;
  open: boolean;
  stats: Record<string, FeedSourceItemStats>;
}) {
  return (
    <div>
      {name === null ? null : <FeedGroupHeader count={members.length} name={name} onToggle={onToggleGroup} open={open} />}
      {open ? members.map((subscription) => {
        const failure = classifyFeedFailure(subscription, { everyFeedFailing, now });
        return (
          <FeedSubscriptionRow
            count={stats[subscription.id]?.count ?? 0}
            expanded={expandedId === subscription.id}
            failure={failure}
            key={subscription.id}
            latestAt={stats[subscription.id]?.latestAt ?? null}
            onOpenMenu={onOpenMenu}
            onToggle={() => onToggle(subscription.id)}
            subscription={subscription}
          >
            {expandedId === subscription.id ? (
              <FeedSubscriptionDetails bufferView={bufferView} failure={failure} groupNames={groupNames} onCollapse={() => onToggle(subscription.id)} subscription={subscription} />
            ) : null}
          </FeedSubscriptionRow>
        );
      }) : null}
    </div>
  );
}

/** The management table: the column titles, then the subscriptions under collapsible groups, the ungrouped ones last. */
export function FeedSubscriptionTable({ bufferView, everyFeedFailing, expandedId, groupNames, now, onOpenMenu, onToggle, stats, subscriptions, total }: {
  bufferView: FeedBufferSettingsView | null;
  everyFeedFailing: boolean;
  expandedId: string | null;
  groupNames: readonly string[];
  now: number;
  onOpenMenu: ComponentProps<typeof FeedSubscriptionRow>['onOpenMenu'];
  onToggle: (id: string) => void;
  stats: Record<string, FeedSourceItemStats>;
  subscriptions: FeedSubscription[];
  total: number;
}) {
  const { t } = useLocalization();
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  if (total === 0) return <p className="px-2 py-3 text-ui-md text-foreground/64">{t('desktop.feed.noSubscriptions')}</p>;
  const { groups, ungrouped } = groupFeedSubscriptions(subscriptions);
  const sections = [
    ...groups.map((group) => ({ key: group.name, members: group.subscriptions, name: group.name })),
    ...(ungrouped.length > 0 ? [{ key: FEED_UNGROUPED_COLLAPSE_KEY, members: ungrouped, name: groups.length > 0 ? t('desktop.feed.ungrouped') : null }] : [])
  ];
  const toggleGroup = (key: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  return (
    <div>
      <div className={`grid items-center gap-3 border-b border-foreground/[0.08] px-2 py-2 text-ui-xs text-foreground/45 ${FEED_TABLE_COLUMNS}`}>
        <span>{t('desktop.feed.manage.column.name')}</span>
        <span className="text-right">{t('desktop.feed.manage.column.posts')}</span>
        <span className="text-right">{t('desktop.feed.manage.column.lastPost')}</span>
        <span />
      </div>
      {sections.map((section) => (
        <FeedTableSection
          bufferView={bufferView}
          everyFeedFailing={everyFeedFailing}
          expandedId={expandedId}
          groupNames={groupNames}
          key={section.key}
          members={section.members}
          name={section.name}
          now={now}
          onOpenMenu={onOpenMenu}
          onToggle={onToggle}
          onToggleGroup={() => toggleGroup(section.key)}
          open={section.name === null || !collapsed.has(section.key)}
          stats={stats}
        />
      ))}
    </div>
  );
}
