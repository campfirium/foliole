import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../shared/ui';
import { AppNoticeDialog } from '../../shared/ui/AppNoticeDialog';
import { useFormalImportSkippedImagesNotice } from '../hooks/formalImportSkippedImagesNotice';

const REASON_KEYS = {
  ambiguous: 'desktop.importSkippedImages.ambiguous',
  missing: 'desktop.importSkippedImages.missing',
  unreadable: 'desktop.importSkippedImages.unreadable',
  unsupported: 'desktop.importSkippedImages.unsupported'
} as const;

function closeNotice() {
  useFormalImportSkippedImagesNotice.setState({ documents: [] });
}

export function FormalImportSkippedImagesDialog() {
  const t = useTranslation();
  const documents = useFormalImportSkippedImagesNotice(state => state.documents);
  return (
    <AppNoticeDialog open={documents.length > 0} onOpenChange={open => { if (!open) closeNotice(); }}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent layout="notice">
          <AppDialogTitle>{t('desktop.importSkippedImages.title')}</AppDialogTitle>
          <AppDialogBody>
            <AppDialogDescription>{t('desktop.importSkippedImages.description')}</AppDialogDescription>
            <div className="mt-2 max-h-60 overflow-auto break-all text-sm">
              {documents.map((document, index) => <section key={index} className="mt-2 first:mt-0">
                <h3 className="font-medium">{document.sourceName}</h3>
                <ul className="mt-1">
                  {document.images.map((image, at) => <li key={at}>{image.path} — {t(REASON_KEYS[image.reason])}</li>)}
                </ul>
              </section>)}
            </div>
            {documents.some(document => document.suggestPackage)
              ? <p className="mt-3 text-sm">{t('desktop.importSkippedImages.zipHint')}</p> : null}
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton>{t('desktop.superMemoDrafts.close')}</AppButton></AppDialogClose>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}
