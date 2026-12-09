import { AlertCircle } from 'lucide-react';
import { type MouseEvent as ReactMouseEvent, type ReactNode, useMemo, useRef, useState } from 'react';

import { classifyFeedFailure, isEveryFeedFailing } from '../../../../lib/core/feed/feedFailure';
import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { getNodeListScrollContainerClassName } from '../../../features/nodes/components/nodeListTreeContentLayout';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { type Translate, useLocalization } from '../../../shared/localization/LocalizationProvider';
import { FeedSourceAvatar } from '../../../shared/ui/feed/FeedSourceAvatar';

import { feedGapShortText } from './feedManagementModel';
import { FeedSubscriptionEditDialog } from './FeedSubscriptionEditDialog';
import { FeedTreeContextMenu, type FeedTreeMenuState, openFeedTreeMenu } from './FeedTreeContextMenu';
import { useRevealActiveRowOnOpen } from './feedViewSession';
import { sumFeedUnreadCounts, useFeedUnreadCounts } from './feedViewStore';
import type { useFeedViewModel } from './useFeedViewModel';

type FeedViewModel = ReturnType<typeof useFeedViewModel>;

/** Collapse key for the ungrouped subscriptions section; cannot collide with user OPML group names. */
export const FEED_UNGROUPED_COLLAPSE_KEY = '__feed_ungrouped__';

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

/** Returns every collapsible group key currently present in the Feed subscription tree. */
export function collectFeedCollapsibleGroupKeys(subscriptions: readonly FeedSubscription[]) {
  const { groups, ungrouped } = groupFeedSubscriptions([...subscriptions]);
  return [...groups.map((group) => group.name), ...(ungrouped.length > 0 ? [FEED_UNGROUPED_COLLAPSE_KEY] : [])];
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
  leafLeading?: ReactNode;
  note?: string;
  onContextMenu?: (event: ReactMouseEvent<HTMLButtonElement>) => void;
  onSelect: () => void;
  onToggle?: () => void;
  problem?: string | null;
}

function renderFeedTreeRow(args: FeedTreeRowArgs, rowSpacing: number) {
  const tooltip = args.problem ?? args.note;
  return (
    <NodeTreeRow
      depth={args.depth}
      descendantCount={args.count}
      hasChildren={Boolean(args.onToggle)}
      isActive={args.active}
      isCollapsed={Boolean(args.collapsed)}
      isSelected={args.active}
      key={args.id}
      label={args.label}
      {...(args.leafLeading ? { leafLeading: args.leafLeading } : {})}
      {...(tooltip ? { labelTooltipText: tooltip } : {})}
      nodeId={args.id}
      {...(args.onContextMenu ? { onContextMenu: (_id: string, event: ReactMouseEvent<HTMLButtonElement>) => args.onContextMenu!(event) } : {})}
      onSelect={args.onSelect}
      onToggleCollapse={args.onToggle ?? (() => undefined)}
      rowSpacing={rowSpacing}
      showIcon={false}
      showLeafChevronPlaceholder={false}
      {...(args.problem ? { trailingLabelContent: <AlertCircle aria-label={args.problem} className="shrink-0 text-foreground/35" size={12} strokeWidth={1.6} /> } : {})}
    />
  );
}

function sumGroupUnread(subscriptions: readonly FeedSubscription[], counts: Readonly<Record<string, number>>) {
  return subscriptions.reduce((total, source) => total + (counts[source.id] ?? 0), 0);
}

type OpenFeedTreeMenu = (event: ReactMouseEvent<HTMLButtonElement>, target: Parameters<typeof openFeedTreeMenu>[1]) => void;

function buildSubscriptionSectionRows(args: {
  collapsedGroups: ReadonlySet<string>;
  counts: Readonly<Record<string, number>>;
  groups: readonly FeedSubscriptionGroup[];
  model: FeedViewModel;
  onToggleGroup: (key: string) => void;
  openMenu: OpenFeedTreeMenu;
  row: (rowArgs: FeedTreeRowArgs) => ReturnType<typeof renderFeedTreeRow>;
  selectGroup: (name: string) => void;
  sourceRow: (source: FeedSubscription, depth: number) => ReturnType<typeof renderFeedTreeRow>;
  t: Translate;
  ungrouped: readonly FeedSubscription[];
}) {
  const { collapsedGroups, counts, groups, model, onToggleGroup, openMenu, row, selectGroup, sourceRow, t, ungrouped } = args;
  const namedRows = groups.flatMap((group) => {
    const collapsed = collapsedGroups.has(group.name);
    return [
      row({
        active: model.groupName === group.name,
        collapsed,
        count: sumGroupUnread(group.subscriptions, counts),
        depth: 0,
        id: `feed-group-${group.name}`,
        label: group.name,
        onContextMenu: (event) => openMenu(event, { kind: 'group', name: group.name, subscriptions: group.subscriptions }),
        onSelect: () => selectGroup(group.name),
        onToggle: () => onToggleGroup(group.name)
      }),
      ...(collapsed ? [] : group.subscriptions.map((source) => sourceRow(source, 0)))
    ];
  });
  if (ungrouped.length === 0) return namedRows;
  const ungroupedCollapsed = collapsedGroups.has(FEED_UNGROUPED_COLLAPSE_KEY);
  return [
    ...namedRows,
    row({
      active: false,
      collapsed: ungroupedCollapsed,
      count: sumGroupUnread(ungrouped, counts),
      depth: 0,
      id: 'feed-group-ungrouped',
      label: t('desktop.feed.ungrouped'),
      onSelect: () => onToggleGroup(FEED_UNGROUPED_COLLAPSE_KEY),
      onToggle: () => onToggleGroup(FEED_UNGROUPED_COLLAPSE_KEY)
    }),
    ...(ungroupedCollapsed ? [] : ungrouped.map((source) => sourceRow(source, 0)))
  ];
}

function useFeedTreeRows(args: {
  collapsedGroups: ReadonlySet<string>;
  model: FeedViewModel;
  onToggleGroup: (key: string) => void;
  openMenu: OpenFeedTreeMenu;
  selectGroup: (name: string) => void;
  selectSource: (id: string | null) => void;
}) {
  const { collapsedGroups, model, onToggleGroup, openMenu, selectGroup, selectSource } = args;
  const { t } = useLocalization();
  const counts = useFeedUnreadCounts();
  const rowSpacing = getNodeListRowSpacing();
  // Only a feed that has failed for days gets the warning icon; a hiccup stays quiet and is explained on the management page.
  const everyFeedFailing = isEveryFeedFailing(model.subscriptions);
  const now = Date.now();
  const unreadOnly = model.filter === 'unread';
  const visibleSubscriptions = useMemo(
    () => (unreadOnly ? model.subscriptions.filter((source) => (counts[source.id] ?? 0) > 0 || source.id === model.sourceId) : model.subscriptions),
    [counts, model.sourceId, model.subscriptions, unreadOnly]
  );
  const { groups, ungrouped } = useMemo(() => groupFeedSubscriptions(visibleSubscriptions), [visibleSubscriptions]);
  const row = (rowArgs: FeedTreeRowArgs) => renderFeedTreeRow(rowArgs, rowSpacing);
  const sourceRow = (source: FeedSubscription, depth: number) => row({
    active: model.sourceId === source.id,
    count: counts[source.id] ?? 0,
    depth,
    id: `feed-source-${source.id}`,
    label: source.title,
    leafLeading: <FeedSourceAvatar feedUrl={source.feedUrl} iconData={source.iconData ?? null} title={source.title} />,
    onContextMenu: (event) => openMenu(event, { kind: 'source', subscription: source }),
    onSelect: () => selectSource(source.id),
    problem: classifyFeedFailure(source, { everyFeedFailing, now }) === 'longTerm' ? t('desktop.feed.failure.longTermShort')
      : source.autoFullTextPaused ? t('desktop.feed.fullText.pausedShort') : source.gap ? feedGapShortText(t, source.gap) : null
  });
  const sectionRows = buildSubscriptionSectionRows({ collapsedGroups, counts, groups, model, onToggleGroup, openMenu, row, selectGroup, sourceRow, t, ungrouped });
  const remoteRows = (unreadOnly ? model.remoteSources.filter((source) => (counts[source.id] ?? 0) > 0 || source.id === model.sourceId) : model.remoteSources).map((source: FeedRemoteSource) => row({
    active: model.sourceId === source.id,
    count: counts[source.id] ?? 0,
    depth: 0,
    id: `feed-remote-${source.id}`,
    label: source.title,
    leafLeading: <FeedSourceAvatar feedUrl={source.id} iconData={source.iconData} title={source.title} />,
    note: feedFetcherLabel(t, source.fetcherDeviceName),
    onSelect: () => selectSource(source.id),
    problem: source.fetcherGone ? t('desktop.feed.fetcherGoneShort') : null
  }));
  const allRow = row({
    active: model.sourceId === null && model.groupName === null,
    count: sumFeedUnreadCounts(counts),
    depth: 0,
    id: 'feed-all-posts',
    label: t('desktop.feed.allPosts'),
    onSelect: () => selectSource(null)
  });
  return [allRow, ...sectionRows, ...remoteRows];
}

/** The Feed tree in the folder column: all posts, collapsible OPML & ungrouped sections, drawn with the library's own tree rows. */
export function FeedSubscriptionColumn({
  collapsedGroups,
  model,
  onToggleGroup
}: {
  collapsedGroups: ReadonlySet<string>;
  model: FeedViewModel;
  onToggleGroup: (key: string) => void;
}) {
  const { t } = useLocalization();
  const [menu, setMenu] = useState<FeedTreeMenuState | null>(null);
  const [editing, setEditing] = useState<FeedSubscription | null>(null);
  const groupNames = useMemo(() => groupFeedSubscriptions(model.subscriptions).groups.map((group) => group.name), [model.subscriptions]);
  const rows = useFeedTreeRows({
    collapsedGroups,
      model,
    onToggleGroup,
    openMenu: (event, target) => openFeedTreeMenu(event, target, setMenu),
    selectGroup: model.setGroupName,
    selectSource: model.setSourceId
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  useRevealActiveRowOnOpen(scrollRef, model.sourceId ?? model.groupName ?? 'all', model.subscriptions.length);
  return (
    <nav aria-label={t('desktop.feed.subscriptions')} className="relative flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative min-h-0 flex-1">
        <div className={getNodeListScrollContainerClassName(false)} data-testid="feed-subscription-column" ref={scrollRef}>
          <section aria-label={t('desktop.feed.subscriptions')} role="tree">{rows}</section>
          {model.subscriptionsLoaded && model.subscriptions.length === 0 && model.remoteSources.length === 0
            ? <p className="px-2 pt-3 text-ui-sm text-foreground/50">{t('desktop.feed.noSubscriptions')}</p> : null}
        </div>
      </div>
      <FeedTreeContextMenu menu={menu} onClose={() => setMenu(null)} onEdit={setEditing} />
      <FeedSubscriptionEditDialog groupNames={groupNames} onClose={() => setEditing(null)} subscription={editing} />
    </nav>
  );
}
