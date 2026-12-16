import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { revealPdfOriginalCopy } from '../../../shared/platform/desktop/pdfCompressActions';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../../shared/ui';
import { AppNoticeDialog } from '../../../shared/ui/AppNoticeDialog';

/** Says where the original went; the folder opens only when the user asks for it. */
export function PdfCompressDoneDialog(props: { onClose: () => void; originalPath: string }) {
  const t = useTranslation();
  return (
    <AppNoticeDialog onOpenChange={(open) => { if (!open) props.onClose(); }} open>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent layout="notice">
          <AppDialogTitle>{t('desktop.pdf.compress.doneTitle')}</AppDialogTitle>
          <AppDialogBody>
            <AppDialogDescription>{t('desktop.pdf.compress.doneDescription')}</AppDialogDescription>
          </AppDialogBody>
          <AppDialogActions>
            <AppButton onClick={() => { void revealPdfOriginalCopy(props.originalPath).catch(() => null); props.onClose(); }}
              variant="subtle">
              {t('desktop.pdf.compress.showInFolder')}
            </AppButton>
            <AppDialogClose asChild><AppButton variant="emphasis">{t('desktop.pdf.compress.done')}</AppButton></AppDialogClose>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}
