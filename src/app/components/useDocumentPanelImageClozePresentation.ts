import { useCallback, useLayoutEffect, useMemo, useRef } from 'react';

import { resolveClozeMaskState } from '../../features/editor/model/clozeRevealChange';
import {
  deriveImageClozeRegionsFromChildren,
  getImageClozeLocator,
  listImageClozePresentationRegions,
  mergeImageClozeRegionGroups
} from '../../features/image-cloze/model/imageCloze';
import {
  getImageClozeAnswerEditorNodeId,
  registerImageClozeEditorPresentation,
  unregisterImageClozeEditorPresentation,
  type ImageClozeEditorPresentation
} from '../../features/image-cloze/model/imageClozePresentation';
import { listQuestionImageKeys, type ClozeAnswerPlacement } from '../../features/image-cloze/model/inPlaceClozeReveal';
import { isTextAnchorLocator, type Node } from '../../features/nodes/model/nodeTypes';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';

import { useDocumentPanelImageInputs } from './useDocumentPanelImageInputs';
import { measureWorkspaceDiagnostic } from './workspaceInputLagRenderDiagnostic';

type ImagePresentationSource = Pick<Node, 'id' | 'content' | 'anchorLink' | 'imageRegions'>;

function registerFocusedImageClozePresentation(
  promptNodeId: string,
  answerNodeId: string | null,
  activeNode: ImagePresentationSource,
  locator: NonNullable<ReturnType<typeof getImageClozeLocator>>,
  answerPlacement: ClozeAnswerPlacement
) {
  const currentRegions = listImageClozePresentationRegions(activeNode.imageRegions).filter(
    (region) => region.attachmentId === locator.attachmentId
  );
  const fallbackRegionId = activeNode.anchorLink?.id ?? 'current';
  const resolvedRegions = currentRegions.length > 0 ? currentRegions : [{ ...locator, id: fallbackRegionId }];
  const currentRegionIds = resolvedRegions.map((region) => region.id);
  registerImageClozeEditorPresentation(promptNodeId, {
    canCreate: false,
    isReviewItem: true,
    focusRegionId: null,
    ...resolveClozeMaskState(currentRegionIds, answerPlacement === 'open'),
    regions: resolvedRegions
  });
  if (answerNodeId) {
    registerImageClozeEditorPresentation(answerNodeId, {
      canCreate: false,
      isReviewItem: true,
      focusRegionId: currentRegionIds[0] ?? null,
      ...resolveClozeMaskState(currentRegionIds, true),
      ...(answerPlacement === 'separate' ? {} : { repeatedImageKeys: listQuestionImageKeys(activeNode.content, locator.attachmentId) }),
      regions: resolvedRegions
    });
  }
  return answerNodeId ? [promptNodeId, answerNodeId] : [promptNodeId];
}

function resolveParentPresentationImageRegions(activeNode: ImagePresentationSource) {
  if (activeNode.anchorLink?.kind === 'highlight') {
    return null;
  }
  return activeNode.imageRegions;
}

function listOccurrenceBoundImageExcerptRegions(args: {
  activeNode: ImagePresentationSource;
  nodesById: Record<string, Node>;
}) {
  return Object.values(args.nodesById).flatMap((node) => {
    const locator = node.anchorLink?.locator;
    if (
      node.parentNodeId !== args.activeNode.id ||
      node.anchorLink?.kind !== 'image-excerpt' ||
      !isTextAnchorLocator(locator) ||
      args.activeNode.content.slice(locator.from, locator.to) !== locator.originalText
    ) {
      return [];
    }
    return (node.imageRegions ?? []).flatMap((group) => {
      if (!locator.originalText.includes(`asset://${group.attachmentId}`)) return [];
      return group.regions.map((region) => ({
        ...region,
        attachmentId: group.attachmentId,
        imageRange: { from: locator.from, to: locator.to },
        openNodeId: node.id
      }));
    });
  });
}

function registerPresentation(args: {
  canCreate: boolean;
  editorNodeId: string | null;
  onOpenNode: (nodeId: string) => void;
  parentRegions: ImageClozeEditorPresentation['regions'];
  answerPlacement: ClozeAnswerPlacement;
  source: ImagePresentationSource | undefined;
}) {
  const { editorNodeId, parentRegions, source } = args;
  if (!editorNodeId || !source) return [];
  const locator = getImageClozeLocator(source.anchorLink);
  if (locator) {
    return registerFocusedImageClozePresentation(editorNodeId, getImageClozeAnswerEditorNodeId(editorNodeId), source, locator, args.answerPlacement);
  }
  if (parentRegions.length === 0 && args.canCreate) return [];
  registerImageClozeEditorPresentation(editorNodeId, {
    canCreate: args.canCreate,
    focusRegionId: null,
    hiddenRegionIds: [],
    onOpenNode: args.onOpenNode,
    outlinedRegionIds: parentRegions.map((region) => region.id),
    regions: parentRegions
  });
  return [editorNodeId];
}

// Registrations are replaced in place, so opening the mask of a card reaches its editor as a mask change only.
export function useDocumentPanelImageClozePresentation(args: {
  activeNode: Node | undefined;
  editorNodeId: string | null;
  nodesById: Record<string, Node>;
  onOpenNode: (nodeId: string) => void;
  answerPlacement?: ClozeAnswerPlacement;
  trashedNodeIds: string[];
}) {
  const { source, selectedNodesById } = useDocumentPanelImageInputs(
    args.editorNodeId ? args.activeNode : undefined, args.nodesById, args.trashedNodeIds
  );
  const { editorNodeId } = args;
  // Other cards keep their registration: replacing it would redraw the formula being revealed.
  const answerPlacement = args.answerPlacement && getImageClozeLocator(source?.anchorLink) ? args.answerPlacement : 'separate';
  const registeredIdsRef = useRef<string[]>([]);
  const onOpenNodeRef = useRef(args.onOpenNode);
  useLayoutEffect(() => {
    onOpenNodeRef.current = args.onOpenNode;
  }, [args.onOpenNode]);
  const onOpenNode = useCallback((nodeId: string) => onOpenNodeRef.current(nodeId), []);
  const canCreate = canCreateSelectionAnnotation(args.activeNode);
  const parentRegions = useMemo(() => {
    if (!source || getImageClozeLocator(source.anchorLink)) return [];
    return [
      ...listImageClozePresentationRegions(
        mergeImageClozeRegionGroups(
          resolveParentPresentationImageRegions(source),
          deriveImageClozeRegionsFromChildren({ nodeId: source.id, nodesById: selectedNodesById })
        )
      ),
      ...listOccurrenceBoundImageExcerptRegions({ activeNode: source, nodesById: selectedNodesById })
    ];
  }, [source, selectedNodesById]);
  useLayoutEffect(() => {
    measureWorkspaceDiagnostic('document-panel-image-cloze-layout-effect', {
      activeNodeId: source?.id,
      editorNodeId,
      imageNodeCount: Object.keys(selectedNodesById).length
    }, () => {
      const registeredIds = registerPresentation({ canCreate, editorNodeId, onOpenNode, parentRegions, answerPlacement, source });
      for (const id of registeredIdsRef.current) {
        if (!registeredIds.includes(id)) unregisterImageClozeEditorPresentation(id);
      }
      registeredIdsRef.current = registeredIds;
    });
  }, [source, editorNodeId, selectedNodesById, onOpenNode, parentRegions, canCreate, answerPlacement]);
  useLayoutEffect(() => () => {
    registeredIdsRef.current.forEach(unregisterImageClozeEditorPresentation);
    registeredIdsRef.current = [];
  }, []);
}
