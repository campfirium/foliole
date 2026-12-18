import { useState } from 'react';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { useFolderSectionOpen } from '../../../features/nodes/components/folderSectionOpenState';
import { FolderSectionRows, useFolderSectionControl } from '../../../features/nodes/components/FolderSectionStack';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { isDesktopRuntime } from '../../../shared/platform/runtime';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../../shared/ui';
import type { ExternalLibrarySelection } from '../externalLibraryBrowseModel';

import { groupFeedSubscriptions } from './FeedSubscriptionColumn';
import { useFeedTreeDrag } from './feedTreeDrag';
import { notifyFeedDataChanged, openFeedView, useFeedUnreadCounts } from './feedViewStore';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

const FEED_HEADING_ID = 'feed-library-heading';

interface FeedLibrarySectionProps {
  isExternalViewOpen: boolean;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  selection: ExternalLibrarySelection;
}

/** Feeds beside the external library: groups and subscriptions whose posts read in place in the main workspace. */
export function FeedLibrarySection(props: FeedLibrarySectionProps) {
  return isDesktopRuntime() ? <VisibleFeedLibrarySection {...props} /> : null;
}

function VisibleFeedLibrarySection({ isExternalViewOpen, onOpenExternalSelection, selection }: FeedLibrarySectionProps) {
  const t = useTranslation();
  const [isOpen, toggleOpen] = useFolderSectionOpen('feeds');
  const [menu, setMenu] = useState<{ left: number; top: number } | null>(null);
  // Neither a source nor a group: the heading itself is open, listing every post like the reference library's heading.
  const selectedRowId = isExternalViewOpen && (selection.kind === 'feed' || selection.kind === 'feed_item')
    ? selection.sourceId ?? (selection.groupName ? groupRowId(selection.groupName) : FEED_HEADING_ID)
    : null;
  const rows = useFeedLibraryRows({
    collapsed: !isOpen,
    onOpen: (sourceId) => onOpenExternalSelection({ kind: 'feed', sourceId }),
    onOpenGroup: (groupName) => onOpenExternalSelection({ groupName, kind: 'feed', sourceId: null }),
    onOpenMenu: (event) => {
      event.preventDefault();
      setMenu({ left: event.clientX, top: event.clientY });
    },
    onToggle: toggleOpen,
    selectedRowId
  });
  return (
    <div className="flex min-w-0 flex-col" data-testid="feed-library-section">
      <section aria-label={t('desktop.feed.librarySection')} className="flex flex-col pb-2" role="tree">
        <FolderSectionRows rows={rows} />
      </section>
      {menu ? <FeedLibraryMenu menu={menu} onClose={() => setMenu(null)} /> : null}
    </div>
  );
}

function FeedUnreadCount({ value }: { value: number }) {
  return value > 0 ? <span className="text-ui-xs tabular-nums text-foreground/45">{value}</span> : null;
}

function groupRowId(name: string) {
  return `feed-library-group-${name}`;
}

function toggled(keys: ReadonlySet<string>, key: string) {
  const next = new Set(keys);
  if (!next.delete(key)) next.add(key);
  return next;
}

/** Groups start closed, like the folders under Home. */
function useFeedGroupCollapse(isSectionOpen: boolean, groupNames: string[]) {
  const [expandedGroups, setExpandedGroups] = useState<ReadonlySet<string>>(new Set());
  const collapsedGroups = new Set(groupNames.filter((name) => !expandedGroups.has(name)));
  useFolderSectionControl(isSectionOpen, groupNames, collapsedGroups,
    (overview) => setExpandedGroups(new Set(overview ? [] : groupNames)));
  return [collapsedGroups, (name: string) => setExpandedGroups((current) => toggled(current, name))] as const;
}

function useFeedLibraryRows(args: {
  collapsed: boolean;
  onOpen: (sourceId: string | null) => void;
  onOpenGroup: (name: string) => void;
  onOpenMenu: (event: React.MouseEvent) => void;
  onToggle: () => void;
  selectedRowId: string | null;
}) {
  const t = useTranslation();
  const rowSpacing = getNodeListRowSpacing();
  const counts = useFeedUnreadCounts();
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const drag = useFeedTreeDrag();
  const { groups, ungrouped } = groupFeedSubscriptions(subscriptions);
  const [collapsedGroups, toggleGroup] = useFeedGroupCollapse(!args.collapsed, groups.map((group) => group.name));
  const folder = (row: FeedFolderRow) => (
    <NodeTreeRow key={row.id} {...drag({ folder: true, group: row.group })} depth={row.depth} hasChildren isActive={args.selectedRowId === row.selectionId} isCollapsed={row.collapsed}
      isSelected={args.selectedRowId === row.selectionId} label={row.label} nodeId={row.id}
      rowSpacing={rowSpacing} showIcon={false} showLeafChevronPlaceholder={false}
      {...(row.count === undefined ? {} : { trailingLabelContent: <FeedUnreadCount value={row.count} /> })}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onKeyDown={(_id, event) => {
        if (event.key !== (row.collapsed ? 'ArrowRight' : 'ArrowLeft')) return;
        event.preventDefault();
        row.onToggle();
      }}
      onSelect={row.onSelect} onToggleCollapse={row.onToggle} />
  );
  const leaf = (source: { id: string; title: string }, depth: number, local?: FeedSubscription) => (
    <NodeTreeRow key={`feed-source-${source.id}`}
      {...drag({ group: local?.groupName ?? null, ...(local ? { source: local } : {}) })} depth={depth} hasChildren={false} isActive={args.selectedRowId === source.id}
      isCollapsed={false} isSelected={args.selectedRowId === source.id} label={source.title} nodeId={`feed-source-${source.id}`}
      rowSpacing={rowSpacing} showIcon={false} showLeafChevronPlaceholder={false}
      trailingLabelContent={<FeedUnreadCount value={counts[source.id] ?? 0} />}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onSelect={() => args.onOpen(source.id)} onToggleCollapse={() => undefined} />
  );
  const heading = folder({ collapsed: args.collapsed, depth: 0, group: null, id: FEED_HEADING_ID, label: t('desktop.feed.librarySection'),
    onSelect: () => args.onOpen(null), onToggle: args.onToggle, selectionId: FEED_HEADING_ID });
  if (args.collapsed) return [heading];
  return [
    heading,
    ...groups.flatMap((group) => {
      const collapsed = collapsedGroups.has(group.name);
      return [
        folder({ collapsed, count: group.subscriptions.reduce((total, source) => total + (counts[source.id] ?? 0), 0), depth: 1, group: group.name,
          id: groupRowId(group.name), label: group.name, onSelect: () => args.onOpenGroup(group.name),
          onToggle: () => toggleGroup(group.name), selectionId: groupRowId(group.name) }),
        ...(collapsed ? [] : group.subscriptions.map((source) => leaf(source, 2, source)))
      ];
    }),
    ...ungrouped.map((source) => leaf(source, 1, source)),
    ...remoteSources.map((source) => leaf(source, 1))
  ];
}

interface FeedFolderRow {
  collapsed: boolean;
  count?: number;
  depth: number;
  group: string | null;
  id: string;
  label: string;
  onSelect: () => void;
  onToggle: () => void;
  selectionId: string;
}

function FeedLibraryMenu({ menu, onClose }: { menu: { left: number; top: number }; onClose: () => void }) {
  const t = useTranslation();
  return (
    <AppSelectionDropdownMenu left={menu.left} onClose={onClose} top={menu.top}>
      <AppSelectionDropdownMenuItem onClick={() => {
        onClose();
        openFeedView();
      }}>
        {t('desktop.feed.openView')}
      </AppSelectionDropdownMenuItem>
      <AppSelectionDropdownMenuItem onClick={() => {
        onClose();
        void getFeedRepository()?.refreshAll().then(() => notifyFeedDataChanged());
      }}>
        {t('desktop.feed.refresh')}
      </AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );
}
