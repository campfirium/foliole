import { useTranslation, type Translate } from '../../../shared/localization/LocalizationProvider';
import { resolveSystemEntryId } from '../../../shared/localization/systemEntryNames';
import { mergeRuntimeReadwiseTopicHighlights } from '../../../shared/platform/readwiseTopicMerge';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import type { NodeDismissTargets } from '../model/nodeDismissTargets';
import { canNodeBeMoved } from '../model/nodeMovementRules';
import { isHomeNode, isProtectedRootNode, isTrashNode, isVirtualNode, isVirtualRootNode } from '../model/specialNodes';
import type { WorkspaceListNodesById } from '../model/workspaceListNode';

import { NodeListContextMenu, type NodeListContextMenuProps } from './NodeListContextMenu';
import { canPostponeTopic, canToggleSequentialReading, hasDismissEntireTopicTargets, hasDismissTargets, hasReturnTargets, hasShelveTopicTarget, hasUnshelveTopicTarget } from './nodeListContextMenuReview';
import { requestNodeListDelete } from './nodeListDeleteAction';
import { createDemoReviewPreviewMenuProps } from './nodeListDemoReviewPreview';
import { createDismissEntireTopicAction, createDismissNodeAction, createReturnNodeAction, createShelveTopicAction, createToggleSequentialReadingAction, createUnshelveTopicAction } from './nodeListMenuActions';
import { createOptionalNodeMenuHandler } from './nodeListMenuOpenHandlers';
import { createCreateNodeHandler, resolveCreateCommands, type NodeListCreateMenuSurface } from './NodeListTreeCreateMenu';
import type { NodeListContextMenuController } from './NodeListTreeHooks';
import type { NodeListState, NodeSelectModifiers } from './NodeListTreeState';
import { requestNodeRename } from './NodeTreeRowRename';

interface NodeListTreeMenuProps {
  contextMenu: NodeListContextMenuController;
  emptyTrashAction?: NodeListContextMenuProps['emptyTrashAction'];
  createMenuSurface?: NodeListCreateMenuSurface;
  createChildNode: (parentNodeId: string, content?: string, kind?: 'folder' | 'topic' | 'item') => Promise<string | null>;
  createGlobalNode: (content?: string, kind?: 'folder' | 'topic' | 'item') => Promise<string | null>;
  createVirtualNode: () => Promise<string | null>;
  deleteNodes: (nodeIds: string[]) => void;
  deleteNodesPermanently: (nodeIds: string[]) => void;
  dismissNode: (nodeId: string, now?: string) => boolean;
  dismissNodes: (targets: NodeDismissTargets, now?: string) => boolean;
  isVirtualViewOpen: boolean;
  nodesById: WorkspaceListNodesById;
  onAddToDive?: (nodeIds: string[]) => void;
  onAddToVirtualFolder?: (nodeIds: string[]) => void;
  onOpenMoveToNode: () => void;
  onOpenPostponeTopic?: (nodeId: string) => void;
  membershipSourceLabel?: string;
  removeMembershipLabel?: 'desktop.nodeList.menu.removeFromDive' | 'desktop.nodeList.menu.removeDirectVirtualReference';
  onRemoveFromCurrentVirtualFolder?: (nodeIds: string[]) => void;
  onCreateTopicFromClipboard?: (parentNodeId: string | null) => void;
  onOpenReviewScheduling?: (nodeId: string) => void;
  onSelect: (nodeId: string, modifiers?: NodeSelectModifiers) => void;
  restoreNode: (nodeId: string) => void;
  returnNode: (nodeId: string, now?: string) => boolean;
  setNodeSequentialReading: (nodeId: string, enabled: boolean, now?: string) => boolean | Promise<boolean>;
  shelveNode: (nodeId: string, now?: string) => boolean;
  state: NodeListState;
  unshelveNode: (nodeId: string, now?: string) => boolean;
}

function buildMenuState(props: NodeListTreeMenuProps) {
  const contextTargets = props.contextMenu.getContextTargets();
  const isNotesMenu = props.contextMenu.contextMenuMode === 'notes' || props.contextMenu.contextMenuMode === 'notes-root';
  const isRootMenu = props.contextMenu.contextMenuMode === 'notes-root';
  const primaryTargetId = contextTargets[0] ?? null;
  const primaryTarget = primaryTargetId ? props.nodesById[primaryTargetId] : undefined;
  const isHomeTarget = isHomeNode(primaryTarget);
  const isSingleNodeTarget = Boolean(primaryTarget && contextTargets.length === 1);
  const showNodeImportActions =
    Boolean(primaryTarget) &&
    primaryTarget?.kind === 'topic' &&
    !primaryTarget.anchorLink &&
    !isVirtualRootNode(primaryTarget) &&
    !isVirtualNode(primaryTarget);

  return {
    contextTargets,
    createMenuSurface: props.createMenuSurface ?? 'folders',
    isHomeTarget,
    isNotesMenu,
    isRootMenu,
    primaryTarget,
    primaryTargetId,
    showDeleteAction: isSingleNodeTarget ? !isProtectedRootNode(primaryTarget) : contextTargets.length > 0,
    showMergeHighlightsIntoTopicAction: showNodeImportActions,
    showAddToVirtualFolderAction: contextTargets.length > 0 && contextTargets.every((nodeId) => {
      const node = props.nodesById[nodeId];
      return node?.kind === 'topic' ||
        (node?.kind === 'folder' && !isProtectedRootNode(node) && !isVirtualNode(node));
    }),
    showMoveToNodeAction: props.createMenuSurface !== 'virtual-topics' && isSingleNodeTarget && canNodeBeMoved(primaryTarget),
    showReviewSchedulingAction: isSingleNodeTarget && !isProtectedRootNode(primaryTarget) && !isVirtualRootNode(primaryTarget) && !isVirtualNode(primaryTarget),
    showPostponeTopicAction: isSingleNodeTarget && canPostponeTopic(primaryTarget),
    showSequentialReadingAction: isSingleNodeTarget && canToggleSequentialReading(primaryTarget, props.nodesById),
    showNodeImportActions,
    showRenameAction: isSingleNodeTarget && (
      Boolean(primaryTargetId && resolveSystemEntryId(primaryTargetId))
      || !isProtectedRootNode(primaryTarget)
    ),
    showVirtualCreateOnly: props.isVirtualViewOpen || (isSingleNodeTarget && isVirtualRootNode(primaryTarget))
  };
}

function createMoveToNodeHandler(props: NodeListTreeMenuProps, primaryTargetId: string | null) {
  return () => {
    if (!primaryTargetId) {
      props.contextMenu.closeContextMenu();
      return;
    }
    if (!canNodeBeMoved(props.nodesById[primaryTargetId])) {
      props.contextMenu.closeContextMenu();
      return;
    }
    props.onSelect(primaryTargetId);
    props.onOpenMoveToNode();
    props.contextMenu.closeContextMenu();
  };
}

function createMergeHighlightsIntoTopicHandler(args: {
  closeContextMenu: () => void;
  primaryTargetId: string | null;
  t: Translate;
}) {
  return () => {
    if (!args.primaryTargetId) {
      args.closeContextMenu();
      return;
    }
    void mergeRuntimeReadwiseTopicHighlights(args.primaryTargetId).then((result) => {
      if (!result || result.status === 'error') {
        showAppRuntimeNotice(args.t('desktop.feedback.mergeFailed'));
      }
    });
    args.closeContextMenu();
  };
}

function buildNodeListActionHandlers(
  props: NodeListTreeMenuProps,
  menuState: ReturnType<typeof buildMenuState>,
  t: Translate
) {
  return {
    onDismissEntireTopic: createDismissEntireTopicAction(
      menuState.primaryTargetId,
      props.dismissNodes,
      props.contextMenu.closeContextMenu
    ),
    onDismissNode: createDismissNodeAction(menuState.primaryTargetId, props.dismissNode, props.contextMenu.closeContextMenu),
    onMergeHighlightsIntoTopic: createMergeHighlightsIntoTopicHandler({
      closeContextMenu: props.contextMenu.closeContextMenu,
      primaryTargetId: menuState.primaryTargetId,
      t
    }),
    onMoveToNode: createMoveToNodeHandler(props, menuState.primaryTargetId),
    onOpenReviewScheduling: createOptionalNodeMenuHandler(menuState.primaryTargetId, props.onOpenReviewScheduling, props.contextMenu.closeContextMenu),
    onOpenPostponeTopic: createOptionalNodeMenuHandler(menuState.primaryTargetId, props.onOpenPostponeTopic, props.contextMenu.closeContextMenu),
    onReturnNode: createReturnNodeAction(menuState.contextTargets, props.returnNode, props.contextMenu.closeContextMenu, t),
    onShelveTopic: createShelveTopicAction(menuState.primaryTargetId, props.shelveNode, props.contextMenu.closeContextMenu),
    onToggleSequentialReading: createToggleSequentialReadingAction({
      closeContextMenu: props.contextMenu.closeContextMenu,
      nodesById: props.nodesById,
      primaryTargetId: menuState.primaryTargetId,
      setNodeSequentialReading: props.setNodeSequentialReading
    }),
    onUnshelveTopic: createUnshelveTopicAction(menuState.primaryTargetId, props.unshelveNode, props.contextMenu.closeContextMenu)
  };
}

function buildNodeListMenuVisibility(
  props: NodeListTreeMenuProps,
  menuState: ReturnType<typeof buildMenuState>
) {
  const showDismissEntireTopicAction = menuState.isNotesMenu && hasDismissEntireTopicTargets(menuState.contextTargets, props.nodesById);
  return {
    showDeleteAction: menuState.showDeleteAction,
    showAddToVirtualFolderAction: menuState.showAddToVirtualFolderAction && Boolean(props.onAddToVirtualFolder),
    showDismissAction: menuState.isNotesMenu && !showDismissEntireTopicAction && hasDismissTargets(menuState.primaryTargetId ? [menuState.primaryTargetId] : [], props.nodesById),
    showDismissEntireTopicAction,
    showMergeHighlightsIntoTopicAction: menuState.showMergeHighlightsIntoTopicAction,
    showMoveToNodeAction: menuState.showMoveToNodeAction,
    showCreateTopicFromClipboardAction: resolveCreateCommands(menuState).some((command) => command.kind === 'topic') && Boolean(props.onCreateTopicFromClipboard),
    showRenameAction: menuState.showRenameAction,
    showReturnAction: menuState.isNotesMenu && hasReturnTargets(menuState.contextTargets, props.nodesById),
    showShelveTopicAction: menuState.isNotesMenu && hasShelveTopicTarget(menuState.contextTargets, props.nodesById),
    showReviewSchedulingAction: menuState.showReviewSchedulingAction && Boolean(props.onOpenReviewScheduling),
    showPostponeTopicAction: menuState.showPostponeTopicAction && Boolean(props.onOpenPostponeTopic),
    showRemoveFromCurrentVirtualFolderAction: props.createMenuSurface === 'virtual-topics' && Boolean(props.onRemoveFromCurrentVirtualFolder),
    showRootCreateOnly: menuState.isRootMenu || menuState.isHomeTarget || menuState.showVirtualCreateOnly,
    showSequentialReadingAction: menuState.isNotesMenu && menuState.showSequentialReadingAction,
    showUnshelveTopicAction: menuState.isNotesMenu && hasUnshelveTopicTarget(menuState.contextTargets, props.nodesById)
  };
}

function buildNodeListContextMenuProps(
  props: NodeListTreeMenuProps,
  menuPosition: NonNullable<NodeListContextMenuController['menuPosition']>,
  menuState: ReturnType<typeof buildMenuState>,
  t: Translate
) {
  const onAddToDive = props.onAddToDive;
  const diveTargets = menuState.contextTargets;
  const canAddToDive = !props.isVirtualViewOpen && diveTargets.length > 0 && diveTargets.every((id) => {
    const node = props.nodesById[id];
    const parent = node?.parentNodeId ? props.nodesById[node.parentNodeId] : undefined;
    const eligibleTopic = node?.kind === 'topic' && !node.anchorLink && (!parent || parent.kind === 'folder');
    return (node?.kind === 'folder' || eligibleTopic) && !isProtectedRootNode(node) && !isVirtualNode(node);
  });
  return {
    ...(onAddToDive && canAddToDive ? { onAddToDive: () => {
      onAddToDive(diveTargets);
      props.contextMenu.closeContextMenu();
    } } : {}),
    ...(menuState.isNotesMenu ? createDemoReviewPreviewMenuProps(menuState.contextTargets, props.nodesById, props.contextMenu.closeContextMenu) : {}),
    createCommands: resolveCreateCommands(menuState),
    ...(props.emptyTrashAction && isTrashNode(menuState.primaryTarget) ? { emptyTrashAction: props.emptyTrashAction } : {}),
    isTrashMenu: props.contextMenu.contextMenuMode === 'trash',
    left: menuPosition.left,
    onClose: props.contextMenu.closeContextMenu,
    onCreateCommand: createCreateNodeHandler(props, menuState),
    onCreateTopicFromClipboard: () => {
      const parentNodeId = menuState.isRootMenu || menuState.isHomeTarget || !menuState.primaryTargetId
        ? null
        : menuState.primaryTargetId;
      props.onCreateTopicFromClipboard?.(parentNodeId);
      props.contextMenu.closeContextMenu();
    },
    onDeleteNode: () => {
      requestNodeListDelete({
        continueInItemColumn: props.createMenuSurface === 'topics' || props.createMenuSurface === 'virtual-topics',
        deleteNodes: props.deleteNodes,
        nodeIds: menuState.contextTargets,
        visibleNodeIds: props.state.noteRowIds
      });
      props.contextMenu.closeContextMenu();
    },
    onDeleteNodePermanently: () => (props.deleteNodesPermanently(menuState.contextTargets), props.contextMenu.closeContextMenu()),
    onAddToVirtualFolder: () => (props.onAddToVirtualFolder?.(menuState.contextTargets), props.contextMenu.closeContextMenu()),
    ...(props.membershipSourceLabel ? { membershipSourceLabel: props.membershipSourceLabel } : {}),
    ...(props.removeMembershipLabel ? { removeMembershipLabel: props.removeMembershipLabel } : {}),
    onRemoveFromCurrentVirtualFolder: () => (props.onRemoveFromCurrentVirtualFolder?.(menuState.contextTargets), props.contextMenu.closeContextMenu()),
    ...buildNodeListActionHandlers(props, menuState, t),
    onRenameNode: () => (requestNodeRename(menuState.primaryTargetId), props.contextMenu.closeContextMenu()),
    readwiseOriginalEpubTargetId: menuState.showNodeImportActions ? menuState.primaryTargetId : null,
    pdfExportTargetId: menuState.showNodeImportActions && menuState.contextTargets.length === 1 ? menuState.primaryTargetId : null,
    onRestoreNode: () => (
      menuState.contextTargets.forEach((id) => props.restoreNode(id)),
      props.contextMenu.closeContextMenu()
    ),
    sequentialReadingEnabled: menuState.primaryTarget?.sequentialReadingEnabled === true,
    ...buildNodeListMenuVisibility(props, menuState),
    top: menuPosition.top
  };
}

export function NodeListTreeMenu(props: NodeListTreeMenuProps) {
  const t = useTranslation();
  const position = props.contextMenu.menuPosition;
  if (!position) return null;
  return <NodeListContextMenu {...buildNodeListContextMenuProps(props, position, buildMenuState(props), t)} />;
}
