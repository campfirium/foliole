const DEMO_REVIEW_PREVIEW_REQUEST_EVENT = 'foliole:demo-review-preview-request';

export function requestDemoReviewPreview(nodeId: string) {
  window.dispatchEvent(new CustomEvent(DEMO_REVIEW_PREVIEW_REQUEST_EVENT, { detail: nodeId }));
}

export function subscribeDemoReviewPreviewRequests(handler: (nodeId: string) => void) {
  const listener = (event: Event) => handler((event as CustomEvent<string>).detail);
  window.addEventListener(DEMO_REVIEW_PREVIEW_REQUEST_EVENT, listener);
  return () => window.removeEventListener(DEMO_REVIEW_PREVIEW_REQUEST_EVENT, listener);
}
