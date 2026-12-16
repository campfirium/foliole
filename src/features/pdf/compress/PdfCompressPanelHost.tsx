import { useEffect, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { PdfCompressDoneDialog } from './PdfCompressDoneDialog';
import { PdfCompressPanel } from './PdfCompressPanel';
import { PDF_COMPRESS_PANEL_REQUEST_EVENT, readPdfCompressPanelRequest } from './pdfCompressPanelRequest';

export function PdfCompressPanelHost() {
  const t = useTranslation();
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

  const handleApplied = (originalPath: string | null) => {
    setNodeId(null);
    // A recompressed topic saved no new original, so there is no folder to point to.
    if (originalPath) setSavedOriginal(originalPath);
    else showAppRuntimeNotice(t('desktop.pdf.compress.applied'), 'success');
  };

  return (
    <>
      {nodeId ? <PdfCompressPanel key={nodeId} nodeId={nodeId} onApplied={handleApplied} onClose={() => setNodeId(null)} /> : null}
      {savedOriginal ? <PdfCompressDoneDialog onClose={() => setSavedOriginal(null)} originalPath={savedOriginal} /> : null}
    </>
  );
}
