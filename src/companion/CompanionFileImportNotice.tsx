import { useTranslation } from '../shared/localization/LocalizationProvider';
import type { CompanionWebLinkNotice } from '../shared/platform/companion/runtime/companionWebLinkImport';
import type { SelectedImportWarning } from '../shared/platform/import/selectedImportFile';
import type { SelectedSkippedImages } from '../shared/platform/import/selectedSkippedImages';
import { AppButton, appShelllessSurfaceClassName } from '../shared/ui';

const REASON_KEYS = {
  ambiguous: 'desktop.importSkippedImages.ambiguous',
  missing: 'desktop.importSkippedImages.missing',
  unreadable: 'desktop.importSkippedImages.unreadable',
  unsupported: 'desktop.importSkippedImages.unsupported'
} as const;

function SkippedImageList({ documents }: { documents: readonly SelectedSkippedImages[] }) {
  const t = useTranslation();
  return <>
    <p>{t('desktop.importSkippedImages.description')}</p>
    <div className="max-h-60 overflow-auto break-all text-sm">
      {documents.map((document, index) => <section key={index} className="mt-2 first:mt-0">
        <h3 className="font-medium">{document.sourceName}</h3>
        <ul className="mt-1">
          {document.images.map((image, at) => <li key={at}>{image.path} — {t(REASON_KEYS[image.reason])}</li>)}
        </ul>
      </section>)}
    </div>
    {documents.some(document => document.suggestPackage)
      ? <p className="text-sm">{t('desktop.importSkippedImages.zipHint')}</p> : null}
  </>;
}

export function CompanionFileImportNotice(props: {
  warning: SelectedImportWarning | null;
  skippedImages?: readonly SelectedSkippedImages[];
  /** What a pasted web address became; shown alone when the import had no other warning. */
  webLinkNotice?: CompanionWebLinkNotice | null;
  onClose(): void;
}) {
  const t = useTranslation();
  if (!props.warning && !props.webLinkNotice) return null;
  return <div className="pointer-events-none fixed inset-0 z-workspace-overlay flex items-center justify-center px-6">
    <div className={appShelllessSurfaceClassName('pointer-events-auto flex w-full max-w-sm flex-col gap-3 px-4 py-3 text-ui-md')}>
      <div role="alert" className="flex flex-col gap-3">
        {!props.warning ? <p>{t(`companion.webLink.${props.webLinkNotice!}`)}</p>
          : props.skippedImages?.length ? <SkippedImageList documents={props.skippedImages} />
          : <p>{t(props.warning === 'images'
            ? 'companion.capture.import.imagesUnavailable' : 'companion.capture.import.conversionIncomplete')}</p>}
      </div>
      <div className="flex justify-end">
        <AppButton onClick={props.onClose} variant="ghost">{t('companion.capture.close')}</AppButton>
      </div>
    </div>
  </div>;
}
