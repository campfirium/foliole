import { useState } from 'react';

import { FolderSectionRows } from '../../../features/nodes/components/FolderSectionStack';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { isDesktopRuntime } from '../../../shared/platform/runtime';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../../shared/ui';
import type { ExternalLibrarySelection } from '../externalLibraryBrowseModel';

import { notifyFeedDataChanged, openFeedView, useFeedUnreadCounts } from './feedViewStore';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

const FEED_HEADING_ID = 'feed-library-heading';

interface FeedLibrarySectionProps {
  isExternalViewOpen: boolean;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  selection: ExternalLibrarySelection;
}

/** Feed beside the external library: subscriptions whose posts read in place in the main workspace. */
export function FeedLibrarySection(props: FeedLibrarySectionProps) {
  return isDesktopRuntime() ? <VisibleFeedLibrarySection {...props} /> : null;
}

function VisibleFeedLibrarySection({ isExternalViewOpen, onOpenExternalSelection, selection }: FeedLibrarySectionProps) {
  const t = useTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const [menu, setMenu] = useState<{ left: number; top: number } | null>(null);
  // `null` source: the heading itself is open, listing every subscription's posts like the reference library's heading.
  const selectedRowId = isExternalViewOpen && (selection.kind === 'feed' || selection.kind === 'feed_item')
    ? selection.sourceId ?? FEED_HEADING_ID
    : null;
  const rows = useFeedLibraryRows({
    collapsed,
    onOpen: (sourceId) => onOpenExternalSelection({ kind: 'feed', sourceId }),
    onOpenMenu: (event) => {
      event.preventDefault();
      setMenu({ left: event.clientX, top: event.clientY });
    },
    onToggle: () => setCollapsed((value) => !value),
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

function useFeedLibraryRows(args: {
  collapsed: boolean;
  onOpen: (sourceId: string | null) => void;
  onOpenMenu: (event: React.MouseEvent) => void;
  onToggle: () => void;
  selectedRowId: string | null;
}) {
  const t = useTranslation();
  const rowSpacing = getNodeListRowSpacing();
  const counts = useFeedUnreadCounts();
  const subscriptions = useFeedSubscriptions();
  const remoteSources = useFeedRemoteSources();
  const leaf = (rowId: string, label: string, count: number, sourceId: string) => (
    <NodeTreeRow key={rowId} depth={1} hasChildren={false} isActive={args.selectedRowId === sourceId}
      isCollapsed={false} isSelected={args.selectedRowId === sourceId} label={label} nodeId={rowId}
      rowSpacing={rowSpacing} showIcon={false} showLeafChevronPlaceholder={false}
      trailingLabelContent={<FeedUnreadCount value={count} />}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onSelect={() => args.onOpen(sourceId)} onToggleCollapse={() => undefined} />
  );
  return [
    <NodeTreeRow key="heading" depth={0} hasChildren isActive={args.selectedRowId === FEED_HEADING_ID} isCollapsed={args.collapsed}
      isSelected={args.selectedRowId === FEED_HEADING_ID} label={t('desktop.feed.librarySection')} nodeId={FEED_HEADING_ID}
      rowSpacing={rowSpacing} showIcon={false} showLeafChevronPlaceholder={false}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onKeyDown={(_id, event) => {
        if (event.key !== (args.collapsed ? 'ArrowRight' : 'ArrowLeft')) return;
        event.preventDefault();
        args.onToggle();
      }}
      onSelect={() => args.onOpen(null)} onToggleCollapse={args.onToggle} />,
    ...(args.collapsed ? [] : [
      ...[...subscriptions, ...remoteSources].map((source) => leaf(`feed-source-${source.id}`, source.title, counts[source.id] ?? 0, source.id))
    ])
  ];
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
