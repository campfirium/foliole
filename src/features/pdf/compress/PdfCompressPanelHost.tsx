import { useEffect, useState } from 'react';

import { PdfCompressPanel } from './PdfCompressPanel';
import { PDF_COMPRESS_PANEL_REQUEST_EVENT, readPdfCompressPanelRequest } from './pdfCompressPanelRequest';

export function PdfCompressPanelHost() {
  const [nodeId, setNodeId] = useState<string | null>(null);
  useEffect(() => {
    const receive = (event: Event) => {
      const next = readPdfCompressPanelRequest(event);
      if (next) setNodeId(next);
    };
    window.addEventListener(PDF_COMPRESS_PANEL_REQUEST_EVENT, receive);
    return () => window.removeEventListener(PDF_COMPRESS_PANEL_REQUEST_EVENT, receive);
  }, []);
  return nodeId ? <PdfCompressPanel key={nodeId} nodeId={nodeId} onClose={() => setNodeId(null)} /> : null;
}
