import { type CSSProperties, type MouseEvent, useMemo, type KeyboardEvent, type ReactNode, type RefObject } from 'react';

import { requestNodeListDelete } from '../../features/nodes/components/nodeListDeleteAction';
import {
  resolveNodeTreeRowVirtualSize
} from '../../features/nodes/components/nodeListRowSpacingSettings';
import { createNodeListRowKeydownHandler } from '../../features/nodes/components/NodeListTreeKeyboard';
import type { NodeSelectModifiers } from '../../features/nodes/components/NodeListTreeState';
import { NodeTreeRow as NodeTreeRowItem } from '../../features/nodes/components/NodeTreeRow';
import type { TopicListTitleLines } from '../../features/nodes/components/topicListTitleLinesSettings';
import type { NodeTreeRow } from '../../features/nodes/model/nodeTree';
import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { definedProps } from '../../shared/lib/definedProps';
import { useStableCallback } from '../../shared/lib/useStableCallback';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { VirtualListSurface } from '../../shared/ui';
import { isEditableKeyboardTarget } from '../hooks/workspaceKeyboardTarget';

import type { WorkspaceTopicTreeDragController } from './workspaceTopicTreeDrag';
import { WorkspaceTopicTreeRowItem } from './WorkspaceTopicTreeRowItem';
import { useWorkspaceTopicTreeRowScrollLayout } from './workspaceTopicTreeScrollPadding';
import './workspace-topic-title-lines.css';

export type WorkspaceTopicTreeScrollPlacement = 'comfort' | 'second-visible-row' | 'near-visible-row';

interface WorkspaceTopicTreeRowsProps {
  activeNodeId: string | null;
  collapsedNodeIds: ReadonlySet<string>;
  drag: WorkspaceTopicTreeDragController;
  nodesById: WorkspaceListNodesById;
  onContextMenu: Parameters<typeof NodeTreeRowItem>[0]['onContextMenu'];
  onDeleteNodes?: (nodeIds: string[]) => void;
  onFocusEditor?: (nodeId: string, origin: HTMLButtonElement) => boolean;
  onRenameNode: (nodeId: string, title: string) => void;
  onSelectNode: (nodeId: string, modifiers?: NodeSelectModifiers) => void;
  onToggleCollapse: (nodeId: string) => void;
  rows: NodeTreeRow[];
  scrollPlacement?: WorkspaceTopicTreeScrollPlacement;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  scrollTargetNodeId?: string | null;
  selectedNodeIds: string[];
  tabStopNodeId?: string;
}

function resolveActiveRowIndex(rows: readonly NodeTreeRow[], activeNodeId: string | null) {
  return activeNodeId ? rows.findIndex((row) => row.node.id === activeNodeId) : null;
}

function resolveSecondVisibleRowAnchorIndex(rows: readonly NodeTreeRow[], activeNodeId: string | null) {
  const activeRowIndex = resolveActiveRowIndex(rows, activeNodeId);
  return activeRowIndex === null || activeRowIndex < 0 ? null : Math.max(activeRowIndex - 1, 0);
}

function resolveNearVisibleRowAnchorIndex(rows: readonly NodeTreeRow[], activeNodeId: string | null) {
  const activeRowIndex = resolveActiveRowIndex(rows, activeNodeId);
  return activeRowIndex === null || activeRowIndex < 0 ? null : Math.max(activeRowIndex - 2, 0);
}

function resolveScrollAnchorIndex(
  rows: readonly NodeTreeRow[],
  scrollTargetNodeId: string | null,
  scrollPlacement: WorkspaceTopicTreeScrollPlacement | undefined
) {
  if (scrollPlacement === 'second-visible-row') {
    return resolveSecondVisibleRowAnchorIndex(rows, scrollTargetNodeId);
  }
  if (scrollPlacement === 'near-visible-row') {
    return resolveNearVisibleRowAnchorIndex(rows, scrollTargetNodeId);
  }
  return null;
}

// First guess for rows not measured yet; mounted rows replace it with their real height.
const LIKELY_WRAPPED_TITLE_LENGTH = 16;

function estimateTitleLines(titleLines: TopicListTitleLines, title: string) {
  if (titleLines === 'two') return 2;
  return titleLines === 'upToTwo' && title.length > LIKELY_WRAPPED_TITLE_LENGTH ? 2 : 1;
}

function getTopicRowKey(row: NodeTreeRow) {
  return row.node.id;
}

function renderWorkspaceTopicTreeVirtualList(args: WorkspaceTopicTreeRowsProps & {
  onRowKeyDown: ReturnType<typeof createNodeListRowKeydownHandler>;
  rowGap: number;
  rowSpacing: number;
  titleFontSize: number;
  titleLines: TopicListTitleLines;
}) {
  return (
    <VirtualListSurface
      key={args.titleLines}
      autoScroll={args.scrollPlacement === 'second-visible-row' || args.scrollPlacement === 'near-visible-row'}
      estimateSize={(index) => resolveNodeTreeRowVirtualSize(args.rowSpacing, index === args.rows.length - 1 ? 0 : args.rowGap, args.titleFontSize, estimateTitleLines(args.titleLines, args.rows[index]?.node.title ?? ''))}
      followEnd={false}
      measureItems={args.titleLines === 'upToTwo'}
      getItemKey={getTopicRowKey}
      items={args.rows}
      renderItem={(row, meta) =>
        <WorkspaceTopicTreeRowItem
          activeNodeId={args.activeNodeId}
          collapsedNodeIds={args.collapsedNodeIds}
          drag={args.drag}
          meta={meta}
          nodesById={args.nodesById}
          onContextMenu={args.onContextMenu}
          onRenameNode={args.onRenameNode}
          onRowKeyDown={args.onRowKeyDown}
          onSelectNode={args.onSelectNode}
          onToggleCollapse={args.onToggleCollapse}
          row={row}
          rowSpacing={args.rowSpacing}
          selectedNodeIds={args.selectedNodeIds}
          {...definedProps({ tabIndex: args.tabStopNodeId === undefined ? undefined : row.node.id === args.tabStopNodeId ? 0 : -1 })}
        />}
      scrollAnchorIndex={resolveScrollAnchorIndex(args.rows, args.scrollTargetNodeId ?? args.activeNodeId, args.scrollPlacement)}
      scrollElementRef={args.scrollContainerRef}
      scrollToIndex={resolveActiveRowIndex(args.rows, args.scrollTargetNodeId ?? args.activeNodeId)}
      threshold={20}
    />
  );
}

function renderWorkspaceTopicTreeRowsSection(args: {
  ariaLabel: string;
  children: ReactNode;
  focusRoundTripEnabled: boolean;
  rowGap: number;
  rowSpacing: number;
  scrollPaddingBottom: number;
  scrollPaddingTop: number;
  titleLines: TopicListTitleLines;
}) {
  return (
    <section
      aria-label={args.ariaLabel}
      className="flex flex-1 flex-col"
      data-node-list-row-gap={String(args.rowGap)}
      data-node-list-row-spacing={String(args.rowSpacing)}
      data-topic-editor-focus-tree={args.focusRoundTripEnabled ? 'true' : undefined}
      data-topic-title-lines={args.titleLines}
      role="tree"
      style={{ '--topic-row-gap': `${args.rowGap}px`, gap: `${args.rowGap}px`, paddingBottom: args.scrollPaddingBottom, paddingTop: args.scrollPaddingTop } as CSSProperties}
    >
      {args.children}
    </section>
  );
}

function useWorkspaceTopicTreeKeydown(props: WorkspaceTopicTreeRowsProps) {
  return useMemo(
    () => {
      const handleNavigation = createNodeListRowKeydownHandler({
        collapsedNodeIds: props.collapsedNodeIds,
        ...(props.onFocusEditor ? {
          onTab: (nodeId, event) => props.onFocusEditor?.(nodeId, event.currentTarget) ?? false
        } : {}),
        onSelect: props.onSelectNode,
        onToggleCollapse: props.onToggleCollapse,
        rows: props.rows
      });
      return (nodeId: string, event: KeyboardEvent<HTMLButtonElement>) => {
        if (props.onDeleteNodes && event.key === 'Delete' && !event.defaultPrevented &&
          !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
          !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229 && !event.repeat &&
          !isEditableKeyboardTarget(event.target)) {
          const nodeIds = props.selectedNodeIds.includes(nodeId) ? props.selectedNodeIds : [nodeId];
          event.preventDefault();
          requestNodeListDelete({
            continueInItemColumn: true,
            deleteNodes: props.onDeleteNodes,
            nodeIds,
            visibleNodeIds: props.rows.map((row) => row.node.id)
          });
          return;
        }
        handleNavigation(nodeId, event);
      };
    },
    [props.collapsedNodeIds, props.onDeleteNodes, props.onFocusEditor, props.onSelectNode, props.onToggleCollapse, props.rows, props.selectedNodeIds]
  );
}

// Rows are memoized: hand them callbacks whose identity survives a list re-render.
function useStableTopicRowHandlers(props: Pick<WorkspaceTopicTreeRowsProps,
  'drag' | 'onContextMenu' | 'onRenameNode' | 'onSelectNode' | 'onToggleCollapse'> & {
    onRowKeyDown: (nodeId: string, event: KeyboardEvent<HTMLButtonElement>) => void;
  }) {
  const onContextMenu = useStableCallback((nodeId: string, event: MouseEvent<HTMLButtonElement>) =>
    props.onContextMenu?.(nodeId, event));
  const onRenameNode = useStableCallback(props.onRenameNode);
  const onRowKeyDown = useStableCallback(props.onRowKeyDown);
  const onSelectNode = useStableCallback(props.onSelectNode);
  const onToggleCollapse = useStableCallback(props.onToggleCollapse);
  const onDragEnd = useStableCallback(props.drag.onDragEnd);
  const onDragEnterNode = useStableCallback(props.drag.onDragEnterNode);
  const onDragLeaveNode = useStableCallback(props.drag.onDragLeaveNode);
  const onDragOverNode = useStableCallback(props.drag.onDragOverNode);
  const onDragStartNode = useStableCallback(props.drag.onDragStartNode);
  const onDropOnNode = useStableCallback(props.drag.onDropOnNode);
  const drag = { ...props.drag, onDragEnd, onDragEnterNode, onDragLeaveNode, onDragOverNode, onDragStartNode, onDropOnNode };
  return { drag, onContextMenu, onRenameNode, onRowKeyDown, onSelectNode, onToggleCollapse };
}

export function WorkspaceTopicTreeRows({
  activeNodeId,
  collapsedNodeIds,
  drag,
  nodesById,
  onContextMenu,
  onDeleteNodes,
  onFocusEditor,
  onRenameNode,
  onSelectNode,
  onToggleCollapse,
  rows,
  scrollPlacement,
  scrollContainerRef,
  scrollTargetNodeId,
  selectedNodeIds,
  tabStopNodeId
}: WorkspaceTopicTreeRowsProps) {
  const t = useTranslation();
  const { navigationTitleFontSize, rowGap, rowSpacing, scrollPaddingBottom, scrollPaddingTop, titleLines } = useWorkspaceTopicTreeRowScrollLayout({
    activeNodeId,
    rows,
    scrollContainerRef,
    scrollPlacement,
    scrollTargetNodeId
  });
  const handleRowKeyDown = useWorkspaceTopicTreeKeydown({ activeNodeId, collapsedNodeIds, drag, nodesById, onContextMenu, onRenameNode, onSelectNode, onToggleCollapse, rows, scrollContainerRef, selectedNodeIds, ...definedProps({ onDeleteNodes, onFocusEditor, scrollPlacement, scrollTargetNodeId, tabStopNodeId }) });
  const rowHandlers = useStableTopicRowHandlers({ drag, onContextMenu, onRenameNode, onRowKeyDown: handleRowKeyDown, onSelectNode, onToggleCollapse });

  return renderWorkspaceTopicTreeRowsSection({
    ariaLabel: t('desktop.workspace.topicList'),
    focusRoundTripEnabled: Boolean(onFocusEditor),
    rowGap,
    rowSpacing,
    scrollPaddingBottom,
    scrollPaddingTop,
    titleLines,
    children: renderWorkspaceTopicTreeVirtualList({
        activeNodeId,
        collapsedNodeIds,
        nodesById,
        ...definedProps({ onFocusEditor }),
        ...rowHandlers,
        rowGap,
        rows,
        rowSpacing,
        titleFontSize: navigationTitleFontSize,
        titleLines,
        scrollContainerRef,
        selectedNodeIds,
        ...definedProps({ scrollPlacement, scrollTargetNodeId, tabStopNodeId })
      })
  });
}
