import { focusTreeItem } from '../../features/nodes/components/NodeListTreeKeyboard';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { trashExternalFile } from '../../shared/platform/external/externalFileTrash';
import { isManagedExternalLibraryFolder } from '../../shared/platform/externalLibraryBrowseModel';
import type { ExternalLibraryFolder } from '../../shared/platform/externalLibraryBrowseRepository';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../shared/ui';
import { requestAppConfirmation } from '../../shared/ui/appConfirmation';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import type { ExternalLibraryDocumentItem, ExternalLibrarySelection } from './externalLibraryBrowseModel';

export interface ExternalFileTrashMenuState {
  document: ExternalLibraryDocumentItem;
  left: number;
  top: number;
}

/** Only folders connected on this computer hold files Foliole can move; mirrors, Readwise and samples do not. */
export function listTrashableFolderIds(folders: ExternalLibraryFolder[]) {
  return new Set(folders
    .filter((folder) => folder.sourceRef && folder.accessMode !== 'remote_mirror' && !folder.isSample
      && !isManagedExternalLibraryFolder(folder))
    .map((folder) => folder.id));
}

/** Asks, moves the file to the system trash, and shows the next document when the trashed one was open. */
export function useTrashExternalFile(args: {
  documents: ExternalLibraryDocumentItem[];
  onOpenDocument: (document: ExternalLibraryDocumentItem) => void;
  onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
  selection: ExternalLibrarySelection;
}) {
  const t = useTranslation();
  return async (document: ExternalLibraryDocumentItem) => {
    const confirmed = await requestAppConfirmation({
      confirmLabel: t('desktop.externalLibrary.trashFile.confirm'),
      description: t('desktop.externalLibrary.trashFile.description'),
      title: t('desktop.externalLibrary.trashFile.title', { name: document.fileName })
    });
    if (!confirmed) return;
    const index = args.documents.findIndex((item) => item.absolutePath === document.absolutePath);
    const next = args.documents[index + 1] ?? args.documents[index - 1];
    const trashed = await trashExternalFile(document).catch((error) => {
      console.error('Failed to move an external file to the system trash', error);
      return false;
    });
    if (!trashed) {
      showAppRuntimeNotice(t('desktop.externalLibrary.trashFile.failed'), 'error');
      return;
    }
    if (args.selection.kind !== 'document' || args.selection.absolutePath !== document.absolutePath) return;
    if (next) {
      args.onOpenDocument(next);
      focusTreeItem(next.absolutePath);
      return;
    }
    args.onOpenExternalSelection({ folderId: document.folderId, kind: 'folder' });
  };
}

export function ExternalFileTrashMenu(props: {
  menu: ExternalFileTrashMenuState | null;
  onClose: () => void;
  onTrash: (document: ExternalLibraryDocumentItem) => void;
}) {
  const t = useTranslation();
  const menu = props.menu;
  if (!menu) return null;
  return (
    <AppSelectionDropdownMenu left={menu.left} onClose={props.onClose} top={menu.top}>
      <AppSelectionDropdownMenuItem onClick={() => {
        props.onClose();
        props.onTrash(menu.document);
      }}>
        {t('desktop.externalLibrary.menu.trashFile')}
      </AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );
}
