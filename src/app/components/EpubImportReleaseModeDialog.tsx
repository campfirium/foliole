import { EpubImportReleaseModeChoice } from '../../features/import/components/EpubImportReleaseModeChoice';
import { EpubImportSplitDialog } from '../../features/import/components/EpubImportSplitDialog';
import { closeEpubImportReleaseModeDialog, useEpubImportReleaseModeDialogSnapshot } from '../hooks/epubImportReleaseModeDialogStore';

export function EpubImportReleaseModeDialog() {
  const snapshot = useEpubImportReleaseModeDialogSnapshot();
  if (!snapshot) return null;
  const { epubOutlines, fileName, filePath } = snapshot.file;
  const close = () => closeEpubImportReleaseModeDialog(null);
  return epubOutlines
    ? <EpubImportSplitDialog fileName={fileName} key={filePath} onClose={close} onSelect={closeEpubImportReleaseModeDialog}
      outlines={epubOutlines} />
    : <EpubImportReleaseModeChoice fileName={fileName} onClose={close}
      onSelect={(mode) => closeEpubImportReleaseModeDialog(mode)} />;
}
