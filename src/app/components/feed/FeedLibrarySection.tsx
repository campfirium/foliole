import { useState } from 'react';

import { FolderSectionRows } from '../../../features/nodes/components/FolderSectionStack';
import { getNodeListRowSpacing } from '../../../features/nodes/components/nodeListRowSpacingSettings';
import { NodeTreeRow } from '../../../features/nodes/components/NodeTreeRow';
import { isInternalFeaturePreviewBuild } from '../../../shared/config/featurePreviews';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { isDesktopRuntime } from '../../../shared/platform/runtime';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../../shared/ui';
import type { ExternalLibrarySelection } from '../externalLibraryBrowseModel';

import { notifyFeedDataChanged, openFeedView, sumFeedUnreadCounts, useFeedUnreadCounts } from './feedViewStore';
import { useFeedRemoteSources, useFeedSubscriptions } from './useFeedViewModel';

const FEED_HEADING_ID = 'feed-library-heading';
const FEED_ALL_ROW_ID = 'feed-library-all';

interface FeedLibrarySectionProps {
  isExternalViewOpen: boolean;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  selection: ExternalLibrarySelection;
}

/** Feed beside the external library: subscriptions whose posts read in place in the main workspace. */
export function FeedLibrarySection(props: FeedLibrarySectionProps) {
  return isInternalFeaturePreviewBuild() && isDesktopRuntime() ? <VisibleFeedLibrarySection {...props} /> : null;
}

function VisibleFeedLibrarySection({ isExternalViewOpen, onOpenExternalSelection, selection }: FeedLibrarySectionProps) {
  const t = useTranslation();
  const [collapsed, setCollapsed] = useState(true);
  const [menu, setMenu] = useState<{ left: number; top: number } | null>(null);
  const selectedRowId = isExternalViewOpen && (selection.kind === 'feed' || selection.kind === 'feed_item')
    ? selection.sourceId ?? FEED_ALL_ROW_ID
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
  const total = sumFeedUnreadCounts(counts);
  const leaf = (rowId: string, label: string, count: number, sourceId: string | null) => (
    <NodeTreeRow key={rowId} depth={1} hasChildren={false} isActive={args.selectedRowId === (sourceId ?? FEED_ALL_ROW_ID)}
      isCollapsed={false} isSelected={args.selectedRowId === (sourceId ?? FEED_ALL_ROW_ID)} label={label} nodeId={rowId}
      rowSpacing={rowSpacing} showIcon={false} showLeafChevronPlaceholder={false}
      trailingLabelContent={<FeedUnreadCount value={count} />}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onSelect={() => args.onOpen(sourceId)} onToggleCollapse={() => undefined} />
  );
  return [
    <NodeTreeRow key="heading" depth={0} hasChildren isActive={false} isCollapsed={args.collapsed} isSelected={false}
      label={t('desktop.feed.librarySection')} nodeId={FEED_HEADING_ID} rowSpacing={rowSpacing} showIcon={false}
      showLeafChevronPlaceholder={false} trailingLabelContent={args.collapsed ? <FeedUnreadCount value={total} /> : null}
      onContextMenu={(_id, event) => args.onOpenMenu(event)}
      onKeyDown={(_id, event) => {
        if (event.key !== (args.collapsed ? 'ArrowRight' : 'ArrowLeft')) return;
        event.preventDefault();
        args.onToggle();
      }}
      onSelect={args.onToggle} onToggleCollapse={args.onToggle} />,
    ...(args.collapsed ? [] : [
      leaf(FEED_ALL_ROW_ID, t('desktop.feed.allPosts'), total, null),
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
