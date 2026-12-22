import { useLayoutEffect, useState, type RefObject } from 'react';

import { getNavigationTitleFontSize } from '../../features/nodes/components/navigationTypographySettings';
import { resolveNodeTreeRowVirtualSize } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { resolveNodeListRowGap } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { getNodeListRowSpacing } from '../../features/nodes/components/nodeListRowSpacingSettings';
import { getTopicListTitleLines } from '../../features/nodes/components/topicListTitleLinesSettings';
import type { NodeTreeRow } from '../../features/nodes/model/nodeTree';
import { useOptionalAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';

import type { WorkspaceTopicTreeScrollPlacement } from './WorkspaceTopicTreeRows';

export function resolveSecondVisibleRowScrollPadding(
  containerHeight: number,
  rowSize: number,
  placement: WorkspaceTopicTreeScrollPlacement | undefined = 'second-visible-row'
) {
  const visibleRowsToReserve = placement === 'near-visible-row' ? 3 : 2;
  return Math.max(0, containerHeight - rowSize * visibleRowsToReserve);
}

function useSecondVisibleRowScrollPadding(args: {
  enabled: boolean;
  placement?: WorkspaceTopicTreeScrollPlacement | undefined;
  rowSize: number;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
}) {
  const [scrollPadding, setScrollPadding] = useState(0);
  useLayoutEffect(() => {
    if (!args.enabled) {
      setScrollPadding(0);
      return;
    }
    const container = args.scrollContainerRef.current;
    if (!container) {
      setScrollPadding(0);
      return;
    }
    const measurePadding = () => {
      setScrollPadding(resolveSecondVisibleRowScrollPadding(container.clientHeight, args.rowSize, args.placement));
    };
    measurePadding();
    const resizeObserver = new ResizeObserver(measurePadding);
    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [args.enabled, args.placement, args.rowSize, args.scrollContainerRef]);
  return scrollPadding;
}

export function useWorkspaceTopicTreeRowScrollLayout(args: {
  activeNodeId: string | null;
  rows: readonly NodeTreeRow[];
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  scrollPlacement: WorkspaceTopicTreeScrollPlacement | undefined;
  scrollTargetNodeId: string | null | undefined;
}) {
  const appearance = useOptionalAppearanceSettings();
  const navigationTitleFontSize = getNavigationTitleFontSize();
  const rowSpacing = appearance?.nodeListRowSpacing ?? getNodeListRowSpacing();
  const rowGap = resolveNodeListRowGap(rowSpacing);
  const titleLines = appearance?.topicListTitleLines ?? getTopicListTitleLines();
  // Only fixed two-line rows are reliably taller; a wrapping row may still be one line.
  const rowSize = resolveNodeTreeRowVirtualSize(rowSpacing, rowGap, navigationTitleFontSize, titleLines === 'two' ? 2 : 1);
  const isReviewScrollPlacement = args.scrollPlacement === 'second-visible-row' || args.scrollPlacement === 'near-visible-row';
  const scrollPaddingTop = resolveReviewScrollPaddingTop({
    activeNodeId: args.activeNodeId,
    rows: args.rows,
    rowSize,
    scrollPlacement: args.scrollPlacement,
    scrollTargetNodeId: args.scrollTargetNodeId
  });
  const scrollPaddingBottom = useSecondVisibleRowScrollPadding({
    enabled: isReviewScrollPlacement,
    placement: args.scrollPlacement,
    rowSize,
    scrollContainerRef: args.scrollContainerRef
  });
  return { navigationTitleFontSize, rowGap, rowSpacing, scrollPaddingBottom, scrollPaddingTop, titleLines };
}

function resolveReviewScrollPaddingTop(args: {
  activeNodeId: string | null;
  rows: readonly NodeTreeRow[];
  rowSize: number;
  scrollPlacement: WorkspaceTopicTreeScrollPlacement | undefined;
  scrollTargetNodeId: string | null | undefined;
}) {
  if (args.scrollPlacement !== 'second-visible-row') {
    return 0;
  }
  const targetNodeId = args.scrollTargetNodeId ?? args.activeNodeId;
  const targetRowIndex = targetNodeId ? args.rows.findIndex((row) => row.node.id === targetNodeId) : -1;
  return targetRowIndex === 0 ? args.rowSize : 0;
}
