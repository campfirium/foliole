import { Download, FileDown, Replace, Wrench } from 'lucide-react';
import { useEffect, useState } from 'react';

import { useLocalization } from '../../../shared/localization/LocalizationProvider';
import { exportNodePdf } from '../../../shared/platform/desktop/attachmentPdfActions';
import { loadNodePdfCompressionSource, pdfOriginalFolderFor, replaceNodePdf } from '../../../shared/platform/desktop/pdfCompressActions';
import { loadRuntimeNodeSourceDetails } from '../../../shared/platform/nodeSourceRuntimeRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { requestPdfCompressPanel } from '../../pdf/compress/pdfCompressPanelRequest';
import { loadTopicRepairTarget } from '../../webPageRepair/topicRepairTargetLoader';
import { requestWebPageRepair, type WebPageRepairTarget } from '../../webPageRepair/webPageRepairRequest';

import { NodeContextMenuItem, NodeContextMenuSeparator } from './nodeListContextMenuPresentation';
import { ReadwiseSourceMenuItems } from './ReadwiseSourceMenuItems';

function usePdfSourceMenuState(nodeId: string | null) {
  const [pdfAvailable, setPdfAvailable] = useState(false);
  const [hasOriginalBackup, setHasOriginalBackup] = useState(false);
  const [repairTarget, setRepairTarget] = useState<WebPageRepairTarget | null>(null);

  useEffect(() => {
    let active = true;
    setPdfAvailable(false);
    setHasOriginalBackup(false);
    setRepairTarget(null);
    if (!nodeId) return () => { active = false; };
    void loadRuntimeNodeSourceDetails(nodeId).then((details) => {
      if (!active) return;
      void loadTopicRepairTarget(nodeId, details).then((target) => {
        if (active) setRepairTarget(target);
      });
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

  return { hasOriginalBackup, pdfAvailable, repairTarget };
}

export function PdfSourceMenuItems(props: {
  hasPreviousGroup: boolean;
  nodeId: string | null;
  readwiseNodeId: string | null;
}) {
  const { locale, t } = useLocalization();
  const { hasOriginalBackup, pdfAvailable, repairTarget } = usePdfSourceMenuState(props.nodeId);

  const exportPdf = async () => {
    if (!props.nodeId) return;
    const result = await exportNodePdf(props.nodeId).catch(() => null);
    if (!result || !['saved', 'cancelled'].includes(result.status)) {
      showAppRuntimeNotice(t('desktop.pdf.export.failed'), 'error');
    }
  };

  const replacePdf = async () => {
    if (!props.nodeId) return;
    const result = await replaceNodePdf(props.nodeId, pdfOriginalFolderFor(locale)).catch(() => null);
    if (result?.status === 'cancelled') return;
    if (result?.status === 'replaced') {
      showAppRuntimeNotice(t('desktop.pdf.replace.done'), 'success');
      return;
    }
    showAppRuntimeNotice(t(result?.status === 'invalid' ? 'desktop.pdf.replace.invalid' : 'desktop.pdf.replace.failed'), 'error');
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
            <NodeContextMenuItem icon={Replace} onSelect={() => void replacePdf()}>
              {t('desktop.pdf.replace.action')}
            </NodeContextMenuItem>
          ) : null}
          <NodeContextMenuItem icon={Download} onSelect={() => void exportPdf()}>
            {t('desktop.pdf.export.action')}
          </NodeContextMenuItem>
        </>
      ) : null}
      {repairTarget ? (
        <>
          {props.hasPreviousGroup ? <NodeContextMenuSeparator /> : null}
          <NodeContextMenuItem icon={Wrench} onSelect={() => requestWebPageRepair(repairTarget)}>
            {t('desktop.webPageRepair.action')}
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
