const DOCUMENT_OUTLINE_REQUEST_EVENT = 'foliole:document-outline-request';

export type DocumentOutlineRequest = 'toggle' | 'dismiss';

let isPinnedOpen = false;

export function isDocumentOutlinePinnedOpen() {
  return isPinnedOpen;
}

export function setDocumentOutlinePinnedOpen(value: boolean) {
  isPinnedOpen = value;
}

export function requestDocumentOutline(request: DocumentOutlineRequest) {
  window.dispatchEvent(new CustomEvent<DocumentOutlineRequest>(DOCUMENT_OUTLINE_REQUEST_EVENT, { detail: request }));
}

export function subscribeDocumentOutlineRequests(listener: (request: DocumentOutlineRequest) => void) {
  const handleRequest = (event: Event) => {
    const request = (event as CustomEvent<DocumentOutlineRequest>).detail;
    if (request === 'toggle' || request === 'dismiss') listener(request);
  };
  window.addEventListener(DOCUMENT_OUTLINE_REQUEST_EVENT, handleRequest);
  return () => window.removeEventListener(DOCUMENT_OUTLINE_REQUEST_EVENT, handleRequest);
}
