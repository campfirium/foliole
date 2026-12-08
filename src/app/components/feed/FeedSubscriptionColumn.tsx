import { AlertCircle } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { getNodeListScrollContainerClassName } from '../../../features/nodes/components/nodeListTreeContentLayout';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';

import { FeedAddSubscriptionForm } from './FeedListParts';
import { feedGapShortText } from './feedManagementModel';
import { sumFeedUnreadCounts, useFeedUnreadCounts } from './feedViewStore';
import type { useFeedViewModel } from './useFeedViewModel';

type FeedViewModel = ReturnType<typeof useFeedViewModel>;

export interface FeedSubscriptionGroup {
  name: string;
  subscriptions: FeedSubscription[];
}

/** Ungrouped subscriptions first, then each OPML folder in name order. */
export function groupFeedSubscriptions(subscriptions: FeedSubscription[]) {
  const ungrouped: FeedSubscription[] = [];
  const groups = new Map<string, FeedSubscription[]>();
  for (const subscription of subscriptions) {
    if (!subscription.groupName) {
      ungrouped.push(subscription);
      continue;
    }
    groups.set(subscription.groupName, [...(groups.get(subscription.groupName) ?? []), subscription]);
  }
  const named = [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, members]): FeedSubscriptionGroup => ({ name, subscriptions: members }));
  return { groups: named, ungrouped };
}

export function feedFetcherLabel(t: Translate, device: string | null) {
  return device ? t('desktop.feed.fetchedBy', { device }) : t('desktop.feed.fetchedByUnknown');
}

interface FeedTreeRowArgs {
  active: boolean;
  collapsed?: boolean;
  count: number;
  depth: number;
  id: string;
  label: string;
  note?: string;
  onSelect: () => void;
  onToggle?: () => void;
  problem?: string | null;
}

function renderFeedTreeRow(args: FeedTreeRowArgs, rowSpacing: number) {
  const tooltip = args.problem ?? args.note;
  return (
    <NodeTreeRow
      depth={args.depth}
      hasChildren={Boolean(args.onToggle)}
      isActive={args.active}
      isCollapsed={Boolean(args.collapsed)}
      isSelected={args.active}
      key={args.id}
      label={args.label}
      {...(tooltip ? { labelTooltipText: tooltip } : {})}
      nodeId={args.id}
      onSelect={args.onSelect}
      onToggleCollapse={args.onToggle ?? (() => undefined)}
      rowSpacing={rowSpacing}
      showIcon={false}
      showLeafChevronPlaceholder={false}
      trailingLabelContent={(
        <span className="inline-flex items-center gap-1.5">
          {args.problem ? <AlertCircle aria-label={args.problem} className="shrink-0 text-destructive" size={13} strokeWidth={1.8} /> : null}
          {args.count > 0 ? <span className="text-ui-xs tabular-nums text-foreground/45">{args.count}</span> : null}
        </span>
      )}
    />
  );
}

function useFeedTreeRows(model: FeedViewModel, managing: boolean, selectSource: (id: string | null) => void, selectGroup: (name: string) => void) {
  const { t } = useLocalization();
  const counts = useFeedUnreadCounts();
  const rowSpacing = getNodeListRowSpacing();
  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const { groups, ungrouped } = useMemo(() => groupFeedSubscriptions(model.subscriptions), [model.subscriptions]);
  const toggleGroup = (name: string) => setCollapsedGroups((previous) => {
    const next = new Set(previous);
    if (next.has(name)) next.delete(name); else next.add(name);
    return next;
  });
  const row = (args: FeedTreeRowArgs) => renderFeedTreeRow(args, rowSpacing);
  const sourceRow = (source: FeedSubscription, depth: number) => row({
    active: !managing && model.sourceId === source.id,
    count: counts[source.id] ?? 0,
    depth,
    id: `feed-source-${source.id}`,
    label: source.title,
    onSelect: () => selectSource(source.id),
    problem: source.lastError ? t('desktop.feed.sourceFailing', { message: source.lastError })
      : source.autoFullTextPaused ? t('desktop.feed.fullText.pausedShort') : source.gap ? feedGapShortText(t, source.gap) : null
  });
  const groupRows = groups.flatMap((group) => {
    const collapsed = collapsedGroups.has(group.name);
    return [
      row({
        active: !managing && model.groupName === group.name,
        collapsed,
        count: group.subscriptions.reduce((total, source) => total + (counts[source.id] ?? 0), 0),
        depth: 0,
        id: `feed-group-${group.name}`,
        label: group.name,
        onSelect: () => selectGroup(group.name),
        onToggle: () => toggleGroup(group.name)
      }),
      ...(collapsed ? [] : group.subscriptions.map((source) => sourceRow(source, 1)))
    ];
  });
  const remoteRows = model.remoteSources.map((source: FeedRemoteSource) => row({
    active: !managing && model.sourceId === source.id,
    count: counts[source.id] ?? 0,
    depth: 0,
    id: `feed-remote-${source.id}`,
    label: source.title,
    note: feedFetcherLabel(t, source.fetcherDeviceName),
    onSelect: () => selectSource(source.id),
    problem: source.fetcherGone ? t('desktop.feed.fetcherGoneShort') : null
  }));
  const allRow = row({
    active: !managing && model.sourceId === null && model.groupName === null,
    count: sumFeedUnreadCounts(counts),
    depth: 0,
    id: 'feed-all-posts',
    label: t('desktop.feed.allPosts'),
    onSelect: () => selectSource(null)
  });
  return [allRow, ...groupRows, ...ungrouped.map((source) => sourceRow(source, 0)), ...remoteRows];
}

/** The Feed tree in the folder column: all posts, OPML folders and subscriptions, drawn with the library's own tree rows. */
export function FeedSubscriptionColumn({ adding, managing, model, onAddingChange, onManagingChange }: {
  adding: boolean;
  managing: boolean;
  model: FeedViewModel;
  onAddingChange: (adding: boolean) => void;
  onManagingChange: (managing: boolean) => void;
}) {
  const { t } = useLocalization();
  const rows = useFeedTreeRows(
    model,
    managing,
    (id) => { model.setSourceId(id); onManagingChange(false); },
    (name) => { model.setGroupName(name); onManagingChange(false); }
  );
  return (
    <nav aria-label={t('desktop.feed.subscriptions')} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      {adding ? <FeedAddSubscriptionForm busy={model.busy} onSubmit={async (url, allow) => { if (await model.addSubscription(url, allow)) onAddingChange(false); }} /> : null}
      <div className="relative min-h-0 flex-1">
        <div className={getNodeListScrollContainerClassName(false)} data-testid="feed-subscription-column">
          <section aria-label={t('desktop.feed.subscriptions')} role="tree">{rows}</section>
          {model.subscriptions.length === 0 && model.remoteSources.length === 0
            ? <p className="px-2 pt-3 text-ui-sm text-foreground/50">{t('desktop.feed.noSubscriptions')}</p> : null}
        </div>
      </div>
    </nav>
  );
}
