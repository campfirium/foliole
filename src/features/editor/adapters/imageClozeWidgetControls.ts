import { getStoredAppLocale } from '../../../shared/localization/appLanguage';
import { translate } from '../../../shared/localization/translations';
import type { ImageClozeDraftRegion } from '../../image-cloze/model/imageCloze';
import type { ImageClozeEditorPresentation } from '../../image-cloze/model/imageClozePresentation';
import type { ImageExcerptTarget } from '../model/imageExcerptRegionSelection';

import { attachOverlayDragHandlers, updateDraftRectElement } from './imageClozeWidgetDraft';
import {
  buildImageClozeRegionDetail,
  createImageClozeActionButton,
  dispatchImageClozeCreate,
  findImageRegionNearBorder,
  toRelativeImagePoint
} from './imageClozeWidgetInteractionHelpers';
import { createImageRegionElement } from './imageClozeWidgetOverlayHelpers';
import { createImageAnnotationDraftButton } from './imageExcerptRegionInteractions';
import { createImageCropDraftButton } from './liveMarkdownImageCrop';
import { originalImageDraft, originalImagePoint } from './liveMarkdownImageCropFrame';
import { IMAGE_FOCUS_EVENT } from './liveMarkdownImageFocus';

export interface ImageClozeDeleteControl {
  button: HTMLButtonElement;
  container: HTMLDivElement;
}

export interface ImageClozeDraftController {
  actionAnchorPoint: () => { x: number; y: number } | null;
  addPendingRegion: (region: ImageClozeDraftRegion) => void;
  consumePendingRegions: () => ImageClozeDraftRegion[];
  draftActions: HTMLDivElement;
  dragHandlers: ReturnType<typeof attachOverlayDragHandlers>;
  hasPendingRegions: () => boolean;
  resetDraft: () => void;
  syncPendingPreview: () => void;
}

export function createDeleteControl(onClick: (event: MouseEvent) => void): ImageClozeDeleteControl {
  const button = createImageClozeActionButton({
    ariaLabel: 'Delete image cloze',
    icon: 'trash',
    onClick
  });
  const container = document.createElement('div');
  container.className = 'cm-md-image-cloze-delete';
  container.hidden = true;
  container.append(button);
  return { button, container };
}

function positionDraftActions(actions: HTMLElement, point: { x: number; y: number } | null) {
  actions.style.left = point ? `${point.x}px` : '';
  actions.style.top = point ? `${point.y}px` : '';
}

// The scroller's client area excludes its scrollbar, which would otherwise cover the control.
function visibleImageArea(overlay: HTMLElement) {
  const scroller = overlay.closest<HTMLElement>('.cm-scroller');
  if (!scroller) return { bottom: window.innerHeight, left: 0, right: window.innerWidth, top: 0 };
  const { left, top } = scroller.getBoundingClientRect();
  return { bottom: top + scroller.clientHeight, left, right: left + scroller.clientWidth, top };
}

// Keeps a floating control (shifted 10px right of its anchor by CSS) inside the area that clips it:
// the editor scroller in the document, the window in the image preview.
export function keepImageControlInView(control: HTMLElement, overlay: HTMLElement, point: { x: number; y: number }) {
  control.hidden = false;
  const bounds = overlay.getBoundingClientRect();
  const view = visibleImageArea(overlay);
  const x = Math.max(view.left - bounds.left - 2, Math.min(point.x, view.right - bounds.left - control.offsetWidth - 18));
  const y = Math.min(view.bottom - bounds.top - 28, Math.max(view.top + 28 - bounds.top, point.y));
  positionDraftActions(control, { x, y });
}

export function createImageClozeDraftController(args: {
  attachmentId: string;
  draftRectElement: HTMLElement;
  from: number;
  overlay: HTMLElement;
  presentation?: ImageClozeEditorPresentation | null;
  regionLayer: HTMLElement;
  to: number;
}): ImageClozeDraftController {
  let actionAnchorPoint: { x: number; y: number } | null = null;
  let pendingRegions: ImageClozeDraftRegion[] = [];
  const draftActions = document.createElement('div');
  draftActions.className = 'cm-md-image-cloze-actions';
  draftActions.hidden = true;
  const dragHandlers = attachOverlayDragHandlers({
    actions: draftActions,
    canStartDrag: (event) => !findImageRegionNearBorder(args.presentation, args.attachmentId, originalImagePoint(args.overlay, toRelativeImagePoint(args.overlay, event))),
    draftRectElement: args.draftRectElement,
    onFinalize: (anchorPoint) => {
      actionAnchorPoint = anchorPoint;
      keepImageControlInView(draftActions, args.overlay, anchorPoint);
    },
    overlay: args.overlay
  });
  const resetDraft = () => {
    actionAnchorPoint = null;
    draftActions.hidden = true;
    positionDraftActions(draftActions, null);
    updateDraftRectElement(args.draftRectElement, null);
  };
  const syncPendingPreview = () => {
    args.regionLayer.querySelectorAll('[data-region-pending="true"]').forEach((element) => element.remove());
    draftActions.dataset.mdImageClozeGrouping = String(pendingRegions.length > 0);
    for (const region of pendingRegions) {
      const preview = createImageRegionElement(region, 'outlined');
      preview.dataset.regionPending = 'true';
      args.regionLayer.append(preview);
    }
  };
  return {
    actionAnchorPoint: () => actionAnchorPoint,
    addPendingRegion(region: ImageClozeDraftRegion) {
      pendingRegions = [...pendingRegions, region];
      syncPendingPreview();
    },
    consumePendingRegions() {
      const nextRegions = [...pendingRegions];
      pendingRegions = [];
      syncPendingPreview();
      return nextRegions;
    },
    draftActions,
    dragHandlers,
    hasPendingRegions: () => pendingRegions.length > 0,
    resetDraft,
    syncPendingPreview
  };
}

type ImageClozeDraftButtonArgs = {
  attachmentId: string;
  draft: ImageClozeDraftController;
  from: number;
  getImageRange?: () => { from: number; to: number };
  host: HTMLElement;
  annotation?: { target: ImageExcerptTarget; image: HTMLImageElement };
  overlay: HTMLElement;
  to: number;
};

function getDraftImageRange(args: ImageClozeDraftButtonArgs) {
  return args.getImageRange?.() ?? { from: args.from, to: args.to };
}

function createConfirmDraftButton(args: ImageClozeDraftButtonArgs) {
  return createImageClozeActionButton({
    ariaLabel: 'Confirm image cloze',
    icon: 'rectangleEllipsis',
    onClick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      const draftRect = args.draft.dragHandlers.getDraftRect();
      if (!draftRect) {
        return;
      }
      const imageRange = getDraftImageRange(args);
      dispatchImageClozeCreate({
        attachmentId: args.attachmentId,
        imageRange,
        regions: [
          ...args.draft.consumePendingRegions(),
          buildImageClozeRegionDetail({ attachmentId: args.attachmentId, draftRect: originalImageDraft(args.overlay, draftRect), from: imageRange.from, to: imageRange.to })
        ]
      });
      args.draft.resetDraft();
    }
  });
}

function createCancelDraftButton(args: Pick<ImageClozeDraftButtonArgs, 'draft'>) {
  return createImageClozeActionButton({
    ariaLabel: 'Cancel image cloze',
    icon: 'x',
    onClick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      args.draft.resetDraft();
    }
  });
}

function createAddDraftRegionButton(args: ImageClozeDraftButtonArgs) {
  return createImageClozeActionButton({
    ariaLabel: 'Add image cloze region',
    icon: 'plus',
    onClick: (event) => {
      event.preventDefault();
      event.stopPropagation();
      const draftRect = args.draft.dragHandlers.getDraftRect();
      if (!draftRect) {
        return;
      }
      const imageRange = getDraftImageRange(args);
      args.draft.addPendingRegion(
        buildImageClozeRegionDetail({ attachmentId: args.attachmentId, draftRect: originalImageDraft(args.overlay, draftRect), from: imageRange.from, to: imageRange.to })
      );
      args.draft.resetDraft();
      args.overlay.hidden = false;
    }
  });
}

function createFocusDraftButton(args: ImageClozeDraftButtonArgs) {
  const label = translate(getStoredAppLocale(), 'desktop.editor.image.focus');
  const button = createImageClozeActionButton({
    ariaLabel: label,
    icon: 'focus',
    onClick: event => {
      event.preventDefault();
      event.stopPropagation();
      const focus = args.draft.dragHandlers.getDraftRect();
      if (!focus || args.draft.hasPendingRegions()) return;
      args.host.dispatchEvent(new CustomEvent(IMAGE_FOCUS_EVENT, { detail: originalImageDraft(args.overlay, focus), bubbles: true }));
      args.draft.resetDraft();
    }
  });
  button.title = label;
  button.classList.add('cm-md-image-focus-action');
  return button;
}

export function appendImageClozeDraftButtons(args: ImageClozeDraftButtonArgs) {
  args.draft.draftActions.append(
    createConfirmDraftButton(args),
    createFocusDraftButton(args),
    createImageCropDraftButton(args),
    createCancelDraftButton(args),
    createAddDraftRegionButton(args)
  );
  if (args.annotation) args.draft.draftActions.append(createImageAnnotationDraftButton({ ...args.annotation,
    attachmentId: args.attachmentId, draft: args.draft, overlay: args.overlay,
    getImageRange: () => getDraftImageRange(args)
  }));
}
