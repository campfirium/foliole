export const PDF_COMPRESS_PANEL_REQUEST_EVENT = 'foliole:pdf-compress-panel-request';

export function requestPdfCompressPanel(nodeId: string) {
  window.dispatchEvent(new CustomEvent<{ nodeId: string }>(PDF_COMPRESS_PANEL_REQUEST_EVENT, { detail: { nodeId } }));
}

export function readPdfCompressPanelRequest(event: Event) {
  return event instanceof CustomEvent && typeof event.detail?.nodeId === 'string' ? event.detail.nodeId as string : null;
}
