import { useState, type ReactNode } from 'react';

import type { NativeUsedAttachment } from '../../../../lib/platform/nativeAttachmentListContract';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';
import { AppNoticeDialog } from '../../../shared/ui/AppNoticeDialog';
import { PdfCompressDoneDialog } from '../../pdf/compress/PdfCompressDoneDialog';
import type { PdfCompressMode } from '../../pdf/compress/pdfCompressEngine';

import { formatAttachmentSize } from './attachmentManagerView';
import type { BatchCompressReport, BatchSkipReason } from './batchCompress';

const MODES: PdfCompressMode[] = ['smaller', 'textOnly'];
const SKIP_ORDER: BatchSkipReason[] = ['notSmaller', 'alreadyCompressed', 'noText', 'unsupported', 'editing', 'protected', 'failed'];
const KEY = 'settings.attachments.manager.compress';

function Section(props: { children: ReactNode; title: string }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-[17px] leading-6">{props.title}</h3>
      {props.children}
    </section>
  );
}

/**
 * Each kind of file gets its own section saying what happens to it, so nothing is applied that the dialog does not
 * show; a selection of one kind only shows that kind.
 */
export function BatchCompressConfirm(props: { files: readonly NativeUsedAttachment[]; onCancel: () => void; onStart: (mode: PdfCompressMode) => void }) {
  const t = useTranslation();
  const [mode, setMode] = useState<PdfCompressMode>('smaller');
  const pdfs = props.files.filter((file) => file.kind === 'pdf').length;
  const images = props.files.length - pdfs;
  const counted = (key: 'sectionImages' | 'sectionPdf' | 'titleFiles' | 'titleImages', count: number) => t(`${KEY}.${key}${count === 1 ? 'One' : ''}`, { count });
  return (
    <AppNoticeDialog onOpenChange={(open) => { if (!open) props.onCancel(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent className="flex max-h-[calc(100vh-2rem)] w-[min(640px,calc(100vw-2rem))] flex-col gap-6 overflow-y-auto rounded-2xl !bg-canvas px-7 pb-7 pt-8" layout="bare">
          <AppDialogTitle className="text-[20px] font-semibold leading-7">{counted(pdfs ? 'titleFiles' : 'titleImages', props.files.length)}</AppDialogTitle>
          <AppDialogBody className="!mt-0 flex flex-col gap-6">
            {pdfs ? (
              <Section title={counted('sectionPdf', pdfs)}>
                <div className="flex flex-col gap-4" role="radiogroup">
                  {MODES.map((id) => (
                    <label className="grid cursor-pointer grid-cols-[22px_minmax(0,1fr)] items-center gap-x-4 gap-y-1" key={id}>
                      <input checked={mode === id} className="size-[22px]" name="batch-compress-mode" onChange={() => setMode(id)} type="radio" />
                      <span className="text-[17px] leading-6">{t(`${KEY}.mode.${id}`)}</span>
                      <span className="col-start-2 text-ui-lg text-foreground/60">{t(`${KEY}.modeHint.${id}`)}</span>
                    </label>
                  ))}
                </div>
              </Section>
            ) : null}
            {images ? (
              <Section title={counted('sectionImages', images)}>
                <p className="-mt-1.5 text-ui-lg text-foreground/60">{t(`${KEY}.imagesHint`)}</p>
              </Section>
            ) : null}
            <AppDialogDescription className="border-t border-foreground/[0.1] pt-6 text-ui-lg">{t(`${KEY}.noteOriginals`)}</AppDialogDescription>
          </AppDialogBody>
          <AppDialogActions className="!mt-0">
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
