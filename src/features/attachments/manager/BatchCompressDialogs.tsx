import { useState } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';
import { AppNoticeDialog } from '../../../shared/ui/AppNoticeDialog';
import { PdfCompressDoneDialog } from '../../pdf/compress/PdfCompressDoneDialog';
import type { PdfCompressMode } from '../../pdf/compress/pdfCompressEngine';

import { formatAttachmentSize } from './attachmentManagerView';
import type { BatchCompressReport, BatchSkipReason } from './batchPdfCompress';

const MODES: PdfCompressMode[] = ['smaller', 'textOnly'];
const SKIP_ORDER: BatchSkipReason[] = ['notSmaller', 'alreadyCompressed', 'noText', 'editing', 'protected', 'failed'];
const KEY = 'settings.attachments.manager.compress';

export function BatchCompressConfirm(props: { count: number; onCancel: () => void; onStart: (mode: PdfCompressMode) => void }) {
  const t = useTranslation();
  const [mode, setMode] = useState<PdfCompressMode>('smaller');
  return (
    <AppNoticeDialog onOpenChange={(open) => { if (!open) props.onCancel(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent layout="notice">
          <AppDialogTitle>{t(`${KEY}.titleFiles`, { count: props.count })}</AppDialogTitle>
          <AppDialogBody className="flex flex-col gap-3">
            <div className="flex flex-col gap-2" role="radiogroup">
              {MODES.map((id) => (
                <label className="flex items-center gap-2 text-ui-sm" key={id}>
                  <input checked={mode === id} name="batch-compress-mode" onChange={() => setMode(id)} type="radio" />
                  {t(`${KEY}.mode.${id}`)}
                </label>
              ))}
            </div>
            <AppDialogDescription>{t(`${KEY}.notePdf`)}</AppDialogDescription>
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton variant="subtle">{t(`${KEY}.cancel`)}</AppButton></AppDialogClose>
            <AppButton onClick={() => props.onStart(mode)} variant="emphasis">{t(`${KEY}.start`)}</AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}

function SkipSummary(props: { skipped: BatchCompressReport['skipped'] }) {
  const t = useTranslation();
  return SKIP_ORDER.map((reason) => {
    const names = props.skipped.filter((entry) => entry.reason === reason).map((entry) => entry.name);
    if (!names.length) return null;
    return (
      <AppDialogDescription className="truncate" key={reason} title={names.join('\n')}>
        {t(`${KEY}.skip.${reason}`, { count: names.length, names: names.join(t(`${KEY}.nameSeparator`)) })}
      </AppDialogDescription>
    );
  });
}

export function BatchCompressDone(props: { onClose: () => void; report: BatchCompressReport }) {
  const t = useTranslation();
  const { report } = props;
  const title = report.stopped ? t(`${KEY}.stoppedTitle`)
    : report.compressed ? t(`${KEY}.doneTitle`, { count: report.compressed }) : t(`${KEY}.noneTitle`);
  return (
    <PdfCompressDoneDialog onClose={props.onClose} originalPath={report.originalPath} title={title}>
      <div className="flex flex-col gap-1.5">
        {report.compressed ? (
          <AppDialogDescription>
            {t(`${KEY}.${report.stopped ? 'freedStopped' : 'freed'}`, { count: report.compressed, size: formatAttachmentSize(report.freedBytes) })}
          </AppDialogDescription>
        ) : null}
        <SkipSummary skipped={report.skipped} />
      </div>
    </PdfCompressDoneDialog>
  );
}
