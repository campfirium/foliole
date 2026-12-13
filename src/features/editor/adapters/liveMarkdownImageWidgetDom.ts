import type { MarkdownImageMatch } from '../model/markdownImageMatches';

function parseImageRange(value: number) {
  return Number.isInteger(value) && value >= 0 ? String(value) : '';
}

export function updateMarkdownImageWidgetDomRange(wrapper: HTMLElement, imageMatch: Pick<MarkdownImageMatch, 'from' | 'to'>) {
  wrapper.dataset.mdImageFrom = parseImageRange(imageMatch.from);
  wrapper.dataset.mdImageTo = parseImageRange(imageMatch.to);
}

export function setMarkdownImageWidgetDomIdentity(
  wrapper: HTMLElement,
  imageMatch: MarkdownImageMatch,
  editorNodeId: string | null,
  presentationVersion: number
) {
  wrapper.dataset.mdImageAlt = imageMatch.alt;
  wrapper.dataset.mdImageAttachmentId = imageMatch.attachmentId ?? '';
  wrapper.dataset.mdImageCrop = JSON.stringify(imageMatch.crop ?? null);
  wrapper.dataset.mdImageDisplay = imageMatch.display;
  wrapper.dataset.mdImageFocusSupported = String(imageMatch.focusEditable !== false);
  wrapper.dataset.mdImageFocus = JSON.stringify(imageMatch.focus ?? null);
  wrapper.dataset.mdImageInitialDisplay = imageMatch.display;
  wrapper.dataset.mdImageDisplayWidth = imageMatch.displayWidth ? String(imageMatch.displayWidth) : '';
  wrapper.dataset.mdImageEditorNodeId = editorNodeId ?? '';
  wrapper.dataset.mdImageLinkHref = imageMatch.linkHref ?? '';
  wrapper.dataset.mdImagePresentationVersion = String(presentationVersion);
  wrapper.dataset.mdImageSource = imageMatch.source;
}

export function canReuseMarkdownImageWidgetDom(
  wrapper: HTMLElement,
  imageMatch: MarkdownImageMatch,
  editorNodeId: string | null
) {
  return (
    wrapper.dataset.mdImageAlt === imageMatch.alt &&
    wrapper.dataset.mdImageCrop === JSON.stringify(imageMatch.crop ?? null) &&
    wrapper.dataset.mdImageAttachmentId === (imageMatch.attachmentId ?? '') &&
    wrapper.dataset.mdImageFocusSupported === String(imageMatch.focusEditable !== false) &&
    wrapper.dataset.mdImageFocus === JSON.stringify(imageMatch.focus ?? null) &&
    wrapper.dataset.mdImageInitialDisplay === imageMatch.display &&
    wrapper.dataset.mdImageDisplayWidth === (imageMatch.displayWidth ? String(imageMatch.displayWidth) : '') &&
    wrapper.dataset.mdImageEditorNodeId === (editorNodeId ?? '') &&
    wrapper.dataset.mdImageLinkHref === (imageMatch.linkHref ?? '') &&
    wrapper.dataset.mdImageSource === imageMatch.source
  );
}
