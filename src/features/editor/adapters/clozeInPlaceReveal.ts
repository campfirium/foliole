import { EditorView } from '@codemirror/view';

import { getFormulaClozeEditorPresentation } from '../../formula-cloze/model/formulaClozePresentation';
import { findFormulaClozeTarget } from '../../formula-cloze/model/formulaClozeTarget';
import { getImageClozeEditorPresentation, type ImageClozeEditorPresentation } from '../../image-cloze/model/imageClozePresentation';
import { collectImageMatches } from '../model/markdownImageMatches';

import { syncSavedRegionLayerState } from './imageClozeWidgetOverlayHelpers';

const surfacePresentations = new WeakMap<Element, ImageClozeEditorPresentation>();

/** The surface's handlers keep this object, so updating it also updates what the zoomed image shows. */
export function trackImageClozeSurface(surface: Element, presentation: ImageClozeEditorPresentation | null | undefined) {
  if (presentation) surfacePresentations.set(surface, presentation);
}

function markRevealing(mask: HTMLElement, wasHidden: boolean, isHidden: boolean) {
  if (isHidden) delete mask.dataset.clozeRevealing;
  else if (wasHidden) mask.dataset.clozeRevealing = 'true';
  return wasHidden && !isHidden;
}

function syncImageMasks(root: HTMLElement, current: ImageClozeEditorPresentation) {
  const revealed: HTMLElement[] = [];
  for (const surface of root.querySelectorAll('.cm-md-image-surface')) {
    const presentation = surfacePresentations.get(surface);
    const layer = surface.querySelector<HTMLElement>('.cm-md-image-cloze-regions');
    if (!presentation || !layer) continue;
    presentation.hiddenRegionIds = current.hiddenRegionIds;
    presentation.outlinedRegionIds = current.outlinedRegionIds;
    const masks = Array.from(layer.querySelectorAll<HTMLElement>('.cm-md-image-cloze-region'));
    const hidden = masks.map(mask => mask.dataset.regionState === 'hidden');
    syncSavedRegionLayerState(layer, presentation, null);
    revealed.push(...masks.filter((mask, index) => markRevealing(mask, hidden[index] === true, mask.dataset.regionState === 'hidden')));
  }
  return revealed;
}

function syncFormulaMasks(root: HTMLElement, editorNodeId: string) {
  const presentation = getFormulaClozeEditorPresentation(editorNodeId);
  if (!presentation) return [];
  return Array.from(root.querySelectorAll<HTMLElement>('.cm-md-formula-cloze-region')).filter(mask => {
    const id = mask.dataset.mdFormulaRegionId ?? '';
    const wasHidden = mask.dataset.mdFormulaRegionHidden === 'true';
    const isHidden = presentation.hiddenRegionIds.includes(id);
    mask.dataset.mdFormulaRegionHidden = String(isHidden);
    mask.dataset.mdFormulaRegionOutlined = String(presentation.outlinedRegionIds.includes(id));
    return markRevealing(mask, wasHidden, isHidden);
  });
}

/** Scrolled away and covered by a toolbar both count as not visible. */
function isMaskVisible(mask: HTMLElement) {
  const box = mask.getBoundingClientRect();
  const hit = mask.ownerDocument.elementFromPoint?.(box.left + box.width / 2, box.top + box.height / 2);
  return Boolean(hit && mask.closest('.cm-line, .cm-md-image-widget, .cm-md-math-widget-block')?.contains(hit));
}

/** A long question can leave its image or formula far off screen; the answer then has to be brought into view. */
function showRevealedRegion(view: EditorView, revealed: HTMLElement[], image: ImageClozeEditorPresentation | null, editorNodeId: string) {
  const [first] = revealed;
  if (first) {
    if (!revealed.some(isMaskVisible)) first.scrollIntoView?.({ block: 'center' });
    return;
  }
  const attachmentId = image?.hiddenRegionIds.length === 0 ? image.regions[0]?.attachmentId : undefined;
  const formula = getFormulaClozeEditorPresentation(editorNodeId);
  const region = formula?.matchByFormulaText && formula.hiddenRegionIds.length === 0 ? formula.regions[0] : undefined;
  if (!attachmentId && !region) return;
  const content = view.state.doc.toString();
  const target = attachmentId
    ? collectImageMatches(0, content).find(match => match.attachmentId === attachmentId)
    : region && findFormulaClozeTarget(region, content);
  if (target) view.dispatch({ effects: EditorView.scrollIntoView(target.from, { y: 'center' }) });
}

export function syncClozeMasksInPlace(view: EditorView, editorNodeId: string | null) {
  if (!editorNodeId) return;
  const image = getImageClozeEditorPresentation(editorNodeId);
  const revealed = [...image ? syncImageMasks(view.dom, image) : [], ...syncFormulaMasks(view.dom, editorNodeId)];
  showRevealedRegion(view, revealed, image, editorNodeId);
}
