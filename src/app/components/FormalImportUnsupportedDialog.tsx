import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  AppButton, AppDialogActions, AppDialogBody, AppDialogClose, AppDialogContent, AppDialogDescription,
  AppDialogOverlay, AppDialogPortal, AppDialogTitle
} from '../../shared/ui';
import { AppNoticeDialog } from '../../shared/ui/AppNoticeDialog';
import { useFormalImportUnsupportedNotice } from '../hooks/formalImportUnsupportedNotice';

const COPY = {
  clipboard: { title: 'desktop.importUnsupported.title', description: 'desktop.importUnsupported.description',
    formats: 'desktop.importUnsupported.clipboardFormats' },
  file: { title: 'desktop.importUnsupported.title', description: 'desktop.importUnsupported.description',
    formats: 'desktop.importUnsupported.formats' },
  // A folder leaves out formats that Import Files accepts, so they are not called unsupported.
  folder: { title: 'desktop.importUnsupported.folderTitle', description: 'desktop.importUnsupported.folderDescription',
    formats: 'desktop.importUnsupported.folderFormats' }
} as const;

/** A folder can hold thousands of other files; the first ones are enough to recognize what was left out. */
const MAX_LISTED_NAMES = 100;

function closeNotice() {
  useFormalImportUnsupportedNotice.setState({ names: [] });
}

export function FormalImportUnsupportedDialog() {
  const t = useTranslation();
  const { entry, names } = useFormalImportUnsupportedNotice();
  const copy = COPY[entry];
  const moreCount = names.length - MAX_LISTED_NAMES;
  return (
    <AppNoticeDialog open={names.length > 0} onOpenChange={open => { if (!open) closeNotice(); }}>
      <AppDialogPortal>
        <AppDialogOverlay />
        <AppDialogContent layout="notice">
          <AppDialogTitle>{t(copy.title)}</AppDialogTitle>
          <AppDialogBody>
            <AppDialogDescription>{t(copy.description)}</AppDialogDescription>
            <ul className="mt-2 max-h-36 overflow-auto break-all text-sm">
              {names.slice(0, MAX_LISTED_NAMES).map((name, index) => <li key={index}>{name}</li>)}
              {moreCount > 0 ? <li>+{moreCount}</li> : null}
            </ul>
            <p className="mt-3 text-sm">{t(copy.formats)}</p>
          </AppDialogBody>
          <AppDialogActions>
            <AppDialogClose asChild><AppButton>{t('desktop.superMemoDrafts.close')}</AppButton></AppDialogClose>
          </AppDialogActions>
        </AppDialogContent>
      </AppDialogPortal>
    </AppNoticeDialog>
  );
}
