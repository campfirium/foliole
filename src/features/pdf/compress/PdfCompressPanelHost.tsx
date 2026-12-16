import { useEffect, useState } from 'react';

import { PdfCompressDoneDialog } from './PdfCompressDoneDialog';
import { PdfCompressPanel } from './PdfCompressPanel';
import { PDF_COMPRESS_PANEL_REQUEST_EVENT, readPdfCompressPanelRequest } from './pdfCompressPanelRequest';

export function PdfCompressPanelHost() {
  const [nodeId, setNodeId] = useState<string | null>(null);
  const [savedOriginal, setSavedOriginal] = useState<string | null>(null);
  useEffect(() => {
    const receive = (event: Event) => {
      const next = readPdfCompressPanelRequest(event);
      if (next) setNodeId(next);
    };
    window.addEventListener(PDF_COMPRESS_PANEL_REQUEST_EVENT, receive);
    return () => window.removeEventListener(PDF_COMPRESS_PANEL_REQUEST_EVENT, receive);
  }, []);

  const handleApplied = (originalPath: string) => {
    setNodeId(null);
    setSavedOriginal(originalPath);
  };

  return (
    <>
      {nodeId ? <PdfCompressPanel key={nodeId} nodeId={nodeId} onApplied={handleApplied} onClose={() => setNodeId(null)} /> : null}
      {savedOriginal ? <PdfCompressDoneDialog onClose={() => setSavedOriginal(null)} originalPath={savedOriginal} /> : null}
    </>
  );
}
