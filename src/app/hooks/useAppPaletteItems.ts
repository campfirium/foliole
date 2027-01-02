import { useMemo } from 'react';

import { canNodeAcceptMovedChildren } from '../../features/nodes/model/nodeContainers';
import { canNodeBeMoved } from '../../features/nodes/model/nodeMovementRules';
import { resolveCopyableNodeLink } from '../../features/nodes/nodeLinkCopy';
import {
  resolveReviewFirstChildNodeId,
  resolveReviewSiblingNodeId,
  resolveReviewSourceTopicNodeId
} from '../../features/review/model/reviewGameNavigation';
import { useContentRegionScaleCommandRevision } from '../../shared/commands/contentRegionScaleCommands';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation, type Translate } from '../../shared/localization/LocalizationProvider';
import { useArticleTargets } from '../../shared/platform/runtime/articleTargets';
import { getHistoryCommandState } from '../../store/historyCommands';
import { isNodeInSubtree } from '../../store/workspaceNodeTreeOrder';
import { resolveUndoCommandTarget } from '../../store/workspaceUndoRouter';
import { useFeedReaderMounted } from '../components/feed/feedSelectionAnnotation';
import { useLibraryCovered } from '../components/feed/feedViewStore';

import { buildAppPaletteItems } from './appCommands';
import type { useWorkspaceControllerState, useWorkspaceSelectors } from './appControllerState';
import { resolveDevPaletteOptions } from './appPaletteDevOptions';
import { buildEditorPaletteOptions } from './appPaletteEditorOptions';
import { canDelayReviewTopic } from './appPaletteNodeActionGuards';
import { useCommandShortcutState } from './reviewHotkeysState';
import { useUndoRouterContentDocumentId, useUndoRouterOwner, type UndoRouterOwner } from './undoRouter';

function canNodeBeMoveTarget(args: {
  activeNodeId: string;
  nodeId: string;
  ws: Pick<ReturnType<typeof useWorkspaceSelectors>, 'nodeOrder' | 'nodesById' | 'trashedNodeIds'>;
}) {
  if (args.nodeId === args.activeNodeId || args.ws.trashedNodeIds.includes(args.nodeId)) {
    return false;
  }
  if (isNodeInSubtree(args.nodeId, args.activeNodeId, args.ws.nodesById as Record<string, import('../../features/nodes/model/nodeTypes').Node>)) {
    return false;
  }
  return canNodeAcceptMovedChildren(
    args.nodeId,
    args.ws.nodeOrder,
    args.ws.nodesById,
    args.activeNodeId,
    new Set(args.ws.trashedNodeIds)
  );
}

function canReimportSelectedTopic(args: {
  activeNodeId: string | null;
  formalImportAvailable: boolean;
  isViewingTrashNode: boolean;
  ws: Pick<ReturnType<typeof useWorkspaceSelectors>, 'nodesById' | 'trashedNodeIds'>;
}) {
  if (!import.meta.env.DEV || !args.formalImportAvailable || args.isViewingTrashNode || !args.activeNodeId) {
    return false;
  }
  const activeNode = args.ws.nodesById[args.activeNodeId];
  return Boolean(activeNode && activeNode.kind !== 'folder' && !args.ws.trashedNodeIds.includes(args.activeNodeId));
}

export function resolveEditorAwarePaletteHistoryOptions(args: {
  activeNodeId: string | null;
  contentDocumentId?: string | null;
  appActionHistory: Parameters<typeof getHistoryCommandState>[0]['appActionHistory'];
  editorOperationHistory: Parameters<typeof getHistoryCommandState>[0]['editorOperationHistory'];
  owner: UndoRouterOwner;
  t: Translate;
}) {
  const target = resolveUndoCommandTarget(args.owner, args.contentDocumentId, args.activeNodeId);
  const undo = getHistoryCommandState({ ...args, mode: 'undo', target });
  const redo = getHistoryCommandState({ ...args, mode: 'redo', target });
  return {
    canRedoWorkspaceAction: redo.enabled,
    canUndoWorkspaceAction: undo.enabled,
    redoWorkspaceActionTitle: redo.title,
    undoWorkspaceActionTitle: undo.title
  };
}

function buildReviewPaletteOptions(
  args: Parameters<typeof useAppPaletteItems>[0],
  activeNodeId: string | null
) {
  const reviewNavigationSource = {
    nodeOrder: args.ws.nodeOrder,
    nodesById: args.ws.nodesById,
    trashedNodeIds: args.ws.trashedNodeIds
  };
  return {
    canRevealAnswer: args.hasReviewCard && args.isCurrentReviewItemGradable && !args.reviewSession.isAnswerRevealed,
    canToggleReviewMode: args.isStudyMode || args.study.canStartStudyMode,
    canGradeReview: args.hasReviewCard && args.isCurrentReviewItemGradable && args.reviewSession.isAnswerRevealed,
    canSoonReadingReview: args.hasReviewCard && !args.isCurrentReviewItemGradable,
    canPostponeReviewTopic: args.hasReviewCard && !args.isCurrentReviewItemGradable,
    canDelayReviewTopic: canDelayReviewTopic(args),
    canReadReviewTopic: args.hasReviewCard && !args.isCurrentReviewItemGradable,
    canDismissReadingReview: args.hasReviewCard && !args.isCurrentReviewItemGradable,
    canScrollReviewReading: args.isStudyMode && args.hasReviewCard,
    canDeleteReviewItem: args.hasReviewCard,
    canReviewNavigateParent: Boolean(args.isStudyMode && activeNodeId && args.ws.nodesById[activeNodeId]?.parentNodeId),
    canReviewNavigateBack: args.isStudyMode && args.nav.canGoBack,
    canReviewNavigateForward: args.isStudyMode && args.nav.canGoForward,
    canReviewNavigateDown: Boolean(args.isStudyMode && activeNodeId && resolveReviewFirstChildNodeId(activeNodeId, reviewNavigationSource)),
    canReviewNavigatePreviousSibling: Boolean(args.isStudyMode && activeNodeId && resolveReviewSiblingNodeId(activeNodeId, -1, reviewNavigationSource)),
    canReviewNavigateNextSibling: Boolean(args.isStudyMode && activeNodeId && resolveReviewSiblingNodeId(activeNodeId, 1, reviewNavigationSource)),
    canDeleteReviewSourceTopic: Boolean(args.isStudyMode && activeNodeId && resolveReviewSourceTopicNodeId(activeNodeId, reviewNavigationSource))
  };
}

function buildPaletteOptions(
  args: Parameters<typeof useAppPaletteItems>[0],
  canMoveToNode: boolean,
  hasNavigableNodes: boolean,
  owner: UndoRouterOwner,
  contentDocumentId: string | null,
  feedViewOpen: boolean,
  t: Translate
) {
  const historyOptions = resolveEditorAwarePaletteHistoryOptions({
    activeNodeId: args.activeNodeId,
    contentDocumentId,
    appActionHistory: args.ws.appActionHistory,
    editorOperationHistory: args.ws.editorOperationHistory,
    owner,
    t
  });
  return {
    ...historyOptions,
    ...(feedViewOpen ? { canRedoWorkspaceAction: false, canUndoWorkspaceAction: false } : {}),
    ...buildEditorPaletteOptions({ ...args, isFeedViewOpen: feedViewOpen }),
    canImportFile: args.formalImportAvailable,
    canImportFolder: args.formalImportAvailable,
    canCopyNodeLink: !feedViewOpen && !args.isViewingTrashNode && Boolean(resolveCopyableNodeLink(args.activeNodeId)),
    canRenameNode: !feedViewOpen && Boolean(args.activeNodeId) && !args.isViewingTrashNode,
    canReimportSelectedTopic: !feedViewOpen && canReimportSelectedTopic(args),
    canResetImportData: args.formalImportAvailable,
    ...resolveDevPaletteOptions(),
    canGoBack: !feedViewOpen && args.nav.canGoBack,
    canGoForward: !feedViewOpen && args.nav.canGoForward,
    canGoToLastChild: !feedViewOpen && args.nav.canGoToLastChild,
    canGoToNode: hasNavigableNodes,
    canMoveToNode: !feedViewOpen && canMoveToNode,
    canGoParent: !feedViewOpen && args.nav.canGoParent,
    ...buildReviewPaletteOptions(args, args.activeNodeId),
    isImmersiveMode: args.isImmersiveMode,
    isDevReviewStatusBarPersistenceEnabled: args.study.isDevReviewStatusBarPersistenceEnabled,
    isReviewMode: args.isStudyMode, t
  };
}

export function useAppPaletteItems(args: {
  activeNodeId: string | null;
  canScrollCurrentDocument?: boolean;
  formalImportAvailable: boolean;
  hasReviewCard: boolean;
  hotkeys: ReturnType<typeof useCommandShortcutState>;
  isImmersiveMode: boolean;
  isEditorReadOnly: boolean;
  isExternalViewOpen: boolean;
  isFoliolePublishedContext: boolean;
  isVirtualViewOpen?: boolean;
  isViewingTrashNode: boolean;
  isReviewOnly: boolean;
  isCurrentReviewItemGradable: boolean;
  isStudyMode: boolean;
  nav: ReturnType<typeof useWorkspaceControllerState>['nav'];
  reviewSession: ReturnType<typeof useWorkspaceSelectors>['reviewSession'];
  study: ReturnType<typeof useWorkspaceControllerState>['study'];
  ws: Pick<ReturnType<typeof useWorkspaceSelectors>, 'appActionHistory' | 'editorOperationHistory' | 'nodeOrder' | 'nodesById' | 'trashedNodeIds'>;
}) {
  const articleTargets = useArticleTargets();
  const contentScaleRevision = useContentRegionScaleCommandRevision();
  const undoRouterOwner = useUndoRouterOwner();
  const undoRouterContentDocumentId = useUndoRouterContentDocumentId();
  const t = useTranslation();
  const feedViewOpen = useLibraryCovered();
  const hasFeedReader = useFeedReaderMounted();
  const hasNavigableNodes = useMemo(
    () => args.ws.nodeOrder.some((nodeId) => !args.ws.trashedNodeIds.includes(nodeId) && Boolean(args.ws.nodesById[nodeId])),
    [args.ws.nodeOrder, args.ws.nodesById, args.ws.trashedNodeIds]
  );
  const canMoveToNode = useMemo(
    () => {
      const activeNodeId = args.activeNodeId;
      return Boolean(
        activeNodeId &&
        canNodeBeMoved(args.ws.nodesById[activeNodeId]) &&
        args.ws.nodeOrder.some((nodeId) => canNodeBeMoveTarget({ activeNodeId, nodeId, ws: args.ws }))
      );
    },
    [args.activeNodeId, args.ws.nodeOrder, args.ws.nodesById, args.ws.trashedNodeIds]
  );

  return useMemo(
    () =>
      buildAppPaletteItems(withFeedReaderAnnotation(
        buildPaletteOptions(args, canMoveToNode, hasNavigableNodes, undoRouterOwner, undoRouterContentDocumentId, feedViewOpen, t),
        hasFeedReader
      )).map(({ shortcuts, ...item }) => ({
        ...item,
        ...definedProps({ shortcuts: Object.hasOwn(args.hotkeys.shortcutMap, item.id)
          ? args.hotkeys.shortcutMap[item.id]
          : shortcuts })
      })),
    [args, articleTargets, canMoveToNode, contentScaleRevision, feedViewOpen, hasFeedReader, hasNavigableNodes, t, undoRouterContentDocumentId, undoRouterOwner]
  );
}

/** A Feed reader accepts highlight, cloze and note: they save the post and continue on its Topic. */
function withFeedReaderAnnotation<T extends { canAnnotateSelection: boolean }>(options: T, hasFeedReader: boolean): T {
  return hasFeedReader ? { ...options, canAnnotateSelection: true } : options;
}
