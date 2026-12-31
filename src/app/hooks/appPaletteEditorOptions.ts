import { isFeaturePreviewVisible } from '../../shared/config/featurePreviews';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';
import { canOpenDocumentComparisonView } from '../components/documentComparisonView';
import { canOpenStructureView } from '../components/structure-view/structureViewAvailability';
import { getSplitTopicUnavailableReason } from '../splitTopicAvailability';

import type { useWorkspaceSelectors } from './appControllerState';
import { canImportHighlightsIntoNode } from './appPaletteHighlightImportCommand';
import { canSendCurrentTopicToEdge } from './sendToEdgeEligibility';

interface EditorPaletteSource {
  activeNodeId: string | null;
  canScrollCurrentDocument?: boolean;
  isViewingTrashNode: boolean;
  isEditorReadOnly?: boolean;
  isExternalViewOpen?: boolean;
  isFeedViewOpen?: boolean;
  isFoliolePublishedContext?: boolean;
  isImmersiveMode?: boolean;
  isReviewOnly?: boolean;
  isStudyMode?: boolean;
  isVirtualViewOpen?: boolean;
  ws: Pick<ReturnType<typeof useWorkspaceSelectors>, 'nodesById' | 'trashedNodeIds'>;
}

function hasCurrentTopic(args: EditorPaletteSource) {
  if (
    !args.activeNodeId ||
    args.isViewingTrashNode ||
    args.ws.trashedNodeIds.includes(args.activeNodeId)
  )
    return false;
  const node = args.ws.nodesById[args.activeNodeId];
  return Boolean(node && node.kind === 'topic' && !node.anchorLink);
}

function canExportCurrentArticle(args: EditorPaletteSource) {
  if (!args.activeNodeId || args.ws.trashedNodeIds.includes(args.activeNodeId)) return false;
  const activeNode = args.ws.nodesById[args.activeNodeId];
  if (!activeNode || activeNode.kind === 'folder') return false;
  return !activeNode.anchorLink || Boolean(activeNode.parentNodeId);
}

function canAnnotateSelection(args: EditorPaletteSource) {
  if (
    !args.activeNodeId ||
    args.isViewingTrashNode ||
    args.ws.trashedNodeIds.includes(args.activeNodeId)
  )
    return false;
  return args.ws.nodesById[args.activeNodeId]?.kind !== 'folder';
}

function canToggleImmersiveMode(args: EditorPaletteSource) {
  if (!args.activeNodeId || args.ws.trashedNodeIds.includes(args.activeNodeId)) return false;
  const activeNode = args.ws.nodesById[args.activeNodeId];
  return Boolean(activeNode && activeNode.kind !== 'folder');
}

function canOpenStructure(args: EditorPaletteSource) {
  return canOpenStructureView({
    activeNode: args.activeNodeId ? args.ws.nodesById[args.activeNodeId] : undefined,
    isEditorReadOnly: args.isEditorReadOnly ?? false,
    isExternalViewOpen: args.isExternalViewOpen ?? false,
    isFeatureVisible: isFeaturePreviewVisible('structureView'),
    isFeedViewOpen: false,
    isImmersiveMode: args.isImmersiveMode ?? false,
    isReviewing: args.isStudyMode ?? false,
    isTrashViewOpen: args.isViewingTrashNode,
    isVirtualViewOpen: args.isVirtualViewOpen ?? false
  });
}

export function buildEditorPaletteOptions(args: EditorPaletteSource) {
  if (args.isFeedViewOpen) {
    return {
      canAnnotateSelection: false,
      canSendToEdge: false,
      canExportCurrentArticle: false,
      canFindInCurrentTopic: false,
      canOpenComparisonView: false,
      canOpenStructureView: false,
      canPublishToFoliole: false,
      canPublishToDiscourse: false,
      canPublishToWordPress: false,
      canSplitCurrentTopic: false,
      canImportHighlights: false,
      canRepairTable: false,
      canCleanFormatting: false,
      canScrollCurrentDocument: Boolean(args.canScrollCurrentDocument),
      canSetNodePriority: false,
      canToggleImmersiveMode: canToggleImmersiveMode(args)
    };
  }
  const canUseCurrentTopic = hasCurrentTopic(args);
  const activeNode = args.activeNodeId ? args.ws.nodesById[args.activeNodeId] : undefined;
  return {
    canAnnotateSelection: canAnnotateSelection(args) && canCreateSelectionAnnotation(activeNode),
    canSendToEdge: canSendCurrentTopicToEdge(args),
    canExportCurrentArticle: canExportCurrentArticle(args),
    canFindInCurrentTopic: canUseCurrentTopic,
    canOpenComparisonView: canOpenDocumentComparisonView({
      activeNode,
      activeNodeId: args.activeNodeId,
      editorNodeId: args.activeNodeId,
      isEditorReadOnly: args.isEditorReadOnly ?? false,
      isExternalViewOpen: args.isExternalViewOpen ?? false,
      isFoliolePublishedContext: args.isFoliolePublishedContext ?? false,
      isImmersiveMode: args.isImmersiveMode ?? false,
      isReviewOnly: args.isReviewOnly ?? false,
      isTrashViewOpen: args.isViewingTrashNode
    }),
    canOpenStructureView: canOpenStructure(args),
    canPublishToFoliole: canUseCurrentTopic,
    canPublishToDiscourse: canUseCurrentTopic,
    canPublishToWordPress: canUseCurrentTopic,
    canSplitCurrentTopic: !getSplitTopicUnavailableReason(activeNode, {
      inTrash: args.isViewingTrashNode || Boolean(args.activeNodeId && args.ws.trashedNodeIds.includes(args.activeNodeId)),
      readOnly: args.isEditorReadOnly ?? false
    }),
    canImportHighlights: canUseCurrentTopic && !args.isExternalViewOpen && canImportHighlightsIntoNode(args.ws.nodesById, args.activeNodeId),
    canRepairTable: canAnnotateSelection(args),
    canCleanFormatting: canAnnotateSelection(args) && !args.isEditorReadOnly && !args.isExternalViewOpen && !args.isReviewOnly,
    canScrollCurrentDocument:
      canUseCurrentTopic &&
      !args.isExternalViewOpen &&
      !args.isReviewOnly &&
      (args.canScrollCurrentDocument ?? true),
    canSetNodePriority: Boolean(args.activeNodeId) && !args.isViewingTrashNode,
    canToggleImmersiveMode: canToggleImmersiveMode(args)
  };
}
