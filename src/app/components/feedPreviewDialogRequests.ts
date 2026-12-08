const OPEN_FEED_PREVIEW_DIALOG_EVENT = 'foliole:open-feed-preview-dialog';

export function requestFeedPreviewDialogOpen() {
  window.dispatchEvent(new Event(OPEN_FEED_PREVIEW_DIALOG_EVENT));
}

export function subscribeFeedPreviewDialogOpen(listener: () => void) {
  window.addEventListener(OPEN_FEED_PREVIEW_DIALOG_EVENT, listener);
  return () => window.removeEventListener(OPEN_FEED_PREVIEW_DIALOG_EVENT, listener);
}
