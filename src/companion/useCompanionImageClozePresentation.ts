import { useLayoutEffect, useMemo, useRef } from 'react';

import type { WorkspaceSnapshot } from '../../lib/core/database/workspaceSnapshot';
import { resolveClozeMaskState } from '../features/editor/model/clozeRevealChange';
import { deriveImageClozeRegionsFromChildren, getImageClozeLocator, listImageClozePresentationRegions, mergeImageClozeRegionGroups } from '../features/image-cloze/model/imageCloze';
import { registerImageClozeEditorPresentation, unregisterImageClozeEditorPresentation, type ImageClozeEditorPresentation } from '../features/image-cloze/model/imageClozePresentation';
import { listQuestionImageKeys, type ClozeAnswerPlacement } from '../features/image-cloze/model/inPlaceClozeReveal';

export function useCompanionImageClozePresentation(snapshot: WorkspaceSnapshot | null, nodeId: string, answerPlacement: ClozeAnswerPlacement = 'separate', content = '') {
  // Other cards keep their registration: replacing it would redraw the formula being revealed.
  const ownLocator = getImageClozeLocator(snapshot?.nodesById[nodeId]?.anchorLink);
  const revealed = answerPlacement === 'open' && ownLocator !== null;
  const ownAttachmentId = answerPlacement === 'separate' ? undefined : ownLocator?.attachmentId;
  const repeatedImageKeys = useMemo(() => ownAttachmentId ? listQuestionImageKeys(content, ownAttachmentId) : undefined, [content, ownAttachmentId]);
  const registeredIds = useRef<string[]>([]);
  useLayoutEffect(() => {
    const node = snapshot?.nodesById[nodeId];
    if (!node || !snapshot) return;
    const locator = getImageClozeLocator(node.anchorLink);
    const regions = locator
      ? listImageClozePresentationRegions(node.imageRegions).filter(region => region.attachmentId === locator.attachmentId)
      : listImageClozePresentationRegions(mergeImageClozeRegionGroups(node.imageRegions,
        deriveImageClozeRegionsFromChildren({ nodeId, nodesById: snapshot.nodesById, trashedNodeIds: snapshot.trashedNodeIds })));
    const current = locator && !regions.length ? [{ ...locator, id: node.anchorLink!.id }] : regions;
    const ids = current.map(region => region.id);
    const base: ImageClozeEditorPresentation = { canCreate: false, isReviewItem: Boolean(locator), regions: current, ...resolveClozeMaskState(ids, !locator || revealed) };
    registerImageClozeEditorPresentation(nodeId, base);
    registerImageClozeEditorPresentation(nodeId + '::answer', { ...base, ...resolveClozeMaskState(ids, true), ...(repeatedImageKeys ? { repeatedImageKeys } : {}) });
    registeredIds.current = [nodeId, nodeId + '::answer'];
  }, [nodeId, snapshot, revealed, repeatedImageKeys]);
  // Kept through a reveal of the same card, so its editor repaints the mask instead of the image.
  useLayoutEffect(() => () => {
    registeredIds.current.forEach(unregisterImageClozeEditorPresentation);
    registeredIds.current = [];
  }, [nodeId, snapshot]);
  const node = snapshot?.nodesById[nodeId];
  return node && snapshot ? listImageClozePresentationRegions(mergeImageClozeRegionGroups(node.imageRegions,
    deriveImageClozeRegionsFromChildren({ nodeId, nodesById: snapshot.nodesById, trashedNodeIds: snapshot.trashedNodeIds }))) : [];
}
