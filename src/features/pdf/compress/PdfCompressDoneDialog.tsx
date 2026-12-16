import type { ReactNode } from 'react';

import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { revealPdfOriginalCopy } from '../../../shared/platform/desktop/pdfCompressActions';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';
import { AppNoticeDialog } from '../../../shared/ui/AppNoticeDialog';

/**
 * Says where the original went; the folder opens only when the user asks for it. A batch passes its own title and
 * summary, and no path when nothing was saved.
 */
export function PdfCompressDoneDialog(props: { children?: ReactNode; onClose: () => void; originalPath: string | null; title?: string }) {
  const t = useTranslation();
  return (
    <AppNoticeDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent layout="notice">
          <AppDialogTitle>{props.title ?? t('desktop.pdf.compress.doneTitle')}</AppDialogTitle>
          <AppDialogBody>
            {props.children ?? <AppDialogDescription>{t('desktop.pdf.compress.doneDescription')}</AppDialogDescription>}
          </AppDialogBody>
          <AppDialogActions>
            {props.originalPath ? (
              <AppButton onClick={() => { void revealPdfOriginalCopy(props.originalPath!).catch(() => null); props.onClose(); }}
                variant="subtle">
                {t('desktop.pdf.compress.showInFolder')}
              </AppButton>
            ) : null}
            <AppDialogClose asChild><AppButton variant="emphasis">{t('desktop.pdf.compress.done')}</AppButton></AppDialogClose>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}
