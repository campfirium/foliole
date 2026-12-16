import { Download, FileDown, RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { exportNodePdf } from '../../../shared/platform/desktop/attachmentPdfActions';
import { loadNodePdfCompressionSource, restoreNodePdfOriginal } from '../../../shared/platform/desktop/pdfCompressActions';
import { loadRuntimeNodeSourceDetails } from '../../../shared/platform/nodeSourceRuntimeRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { requestPdfCompressPanel } from '../../pdf/compress/pdfCompressPanelRequest';

import { NodeContextMenuItem, NodeContextMenuSeparator } from './nodeListContextMenuPresentation';
import { ReadwiseSourceMenuItems } from './ReadwiseSourceMenuItems';

function usePdfSourceMenuState(nodeId: string | null) {
  const [pdfAvailable, setPdfAvailable] = useState(false);
  const [hasOriginalBackup, setHasOriginalBackup] = useState(false);

  useEffect(() => {
    let active = true;
    setPdfAvailable(false);
    setHasOriginalBackup(false);
    if (!nodeId) return () => { active = false; };
    void loadRuntimeNodeSourceDetails(nodeId).then((details) => {
      if (!active) return;
      const available = Boolean(
        details?.sourceNodeId === nodeId &&
        details.importSource?.sourceKind.toLowerCase() === 'pdf' &&
        details.importSource.sourceLocator.startsWith('foliole-asset://attachment/')
      );
      setPdfAvailable(available);
      if (!available) return;
      void loadNodePdfCompressionSource(nodeId).catch(() => null).then((source) => {
        if (active && source?.status === 'ready') setHasOriginalBackup(source.has_original_backup);
      });
    });
    return () => { active = false; };
  }, [nodeId]);

  return { hasOriginalBackup, pdfAvailable };
}

export function PdfSourceMenuItems(props: {
  hasPreviousGroup: boolean;
  nodeId: string | null;
  readwiseNodeId: string | null;
}) {
  const t = useTranslation();
  const { hasOriginalBackup, pdfAvailable } = usePdfSourceMenuState(props.nodeId);

  const exportPdf = async () => {
    if (!props.nodeId) return;
    const result = await exportNodePdf(props.nodeId).catch(() => null);
    if (!result || !['saved', 'cancelled'].includes(result.status)) {
      showAppRuntimeNotice(t('desktop.pdf.export.failed'), 'error');
    }
  };

  const restoreOriginalPdf = async () => {
    if (!props.nodeId) return;
    const result = await restoreNodePdfOriginal(props.nodeId).catch(() => null);
    if (result?.status === 'cancelled') return;
    if (result?.status === 'restored') {
      showAppRuntimeNotice(t('desktop.pdf.compress.undone'), 'success');
      return;
    }
    const key = result?.status === 'hash_mismatch'
      ? 'desktop.pdf.compress.restoreMismatch'
      : 'desktop.pdf.compress.undoFailed';
    showAppRuntimeNotice(t(key), 'error');
  };

  return (
    <>
      {pdfAvailable ? (
        <>
          {props.hasPreviousGroup ? <NodeContextMenuSeparator /> : null}
          <NodeContextMenuItem icon={FileDown} onSelect={() => props.nodeId && requestPdfCompressPanel(props.nodeId)}>
            {t('desktop.pdf.compress.action')}
          </NodeContextMenuItem>
          {hasOriginalBackup ? (
            <NodeContextMenuItem icon={RotateCcw} onSelect={() => void restoreOriginalPdf()}>
              {t('desktop.pdf.compress.restoreAction')}
            </NodeContextMenuItem>
          ) : null}
          <NodeContextMenuItem icon={Download} onSelect={() => void exportPdf()}>
            {t('desktop.pdf.export.action')}
          </NodeContextMenuItem>
        </>
      ) : null}
      <ReadwiseSourceMenuItems
        hasPreviousGroup={props.hasPreviousGroup && !pdfAvailable}
        nodeId={props.readwiseNodeId}
      />
    </>
  );
}
