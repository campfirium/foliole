import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { AppButton, AppErrorState } from '../../shared/ui';

import { PDF_FILE_MISSING_LOAD_ERROR } from './pdfLoadError';

export function PdfDocumentErrorState({ loadError, onRetry }: { loadError: string; onRetry: () => void }) {
  const t = useTranslation();
  const fileMissing = loadError === PDF_FILE_MISSING_LOAD_ERROR;
  return (
    <div className="flex min-h-[360px] w-full items-center justify-center px-6" data-testid="pdf-document-load-error">
      <AppErrorState
        action={
          <AppButton onClick={onRetry} size="sm">
            {t('desktop.pdf.retry')}
          </AppButton>
        }
        description={fileMissing ? t('desktop.pdf.fileMissing.description') : loadError}
        title={t(fileMissing ? 'desktop.pdf.fileMissing.title' : 'desktop.pdf.previewUnavailable')}
      />
    </div>
  );
}
