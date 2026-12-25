import { useEffect, useState } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  dismissReadwiseFolderImportNoticeInRuntime,
  loadReadwiseFolderImportNoticeFromRuntime
} from '../../shared/platform/import/readwiseFolderImportNoticeRuntimeRepository';
import { isDesktopRuntime } from '../../shared/platform/runtime';
import { AppButton, AppDialogActions, AppDialogBody, AppDialogContent, AppDialogOverlay,
  AppDialogPortal, AppDialogTitle, AppNoticeDialog } from '../../shared/ui';

/** Tells people who imported through an Obsidian folder, once, that nothing new will come in. */
export function ReadwiseFolderImportNotice(props: { onOpenReadwiseSettings: () => void }) {
  const t = useTranslation();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!isDesktopRuntime()) return;
    let active = true;
    void loadReadwiseFolderImportNoticeFromRuntime()
      .then((visible) => { if (active) setOpen(visible); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);

  function dismiss() {
    setOpen(false);
    // If this cannot be saved, the notice simply appears again at the next start.
    void dismissReadwiseFolderImportNoticeInRuntime().catch(() => undefined);
  }

  return (
    <AppNoticeDialog open={open} onOpenChange={(next) => { if (!next) dismiss(); }}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent aria-describedby={undefined} layout="notice"
          onPointerDownOutside={(event) => event.preventDefault()}>
          <AppDialogTitle>{t('desktop.readwise.folderRetired.title')}</AppDialogTitle>
          <AppDialogBody>
            <p className="text-sm text-foreground/65">{t('desktop.readwise.folderRetired.description')}</p>
          </AppDialogBody>
          <AppDialogActions>
            <AppButton onClick={dismiss}>{t('desktop.readwise.folderRetired.dismiss')}</AppButton>
            <AppButton onClick={() => { dismiss(); props.onOpenReadwiseSettings(); }} variant="emphasis">
              {t('desktop.readwise.folderRetired.openSettings')}
            </AppButton>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}
