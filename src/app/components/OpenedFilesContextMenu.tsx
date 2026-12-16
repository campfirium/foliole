import type { MouseEvent as ReactMouseEvent } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { removeOpenedFiles } from '../../shared/platform/external/openedFilesRemoval';
import { AppSelectionDropdownMenu, AppSelectionDropdownMenuItem } from '../../shared/ui';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';

import { resolveOpenedRowRemoval } from './openedFilesRemovalModel';

export interface OpenedFilesContextMenuState {
  left: number;
  /** `null` clears the whole list. */
  paths: string[] | null;
  top: number;
}

export function useRemoveOpenedFiles() {
  const t = useTranslation();
  return (paths: readonly string[] | null) => {
    const fail = () => showAppRuntimeNotice(t('desktop.externalLibrary.opened.removeFailed'), 'error');
    void removeOpenedFiles(paths).then((removed) => {
      if (!removed) fail();
    }, (error) => {
      console.error('Failed to remove opened files', error);
      fail();
    });
  };
}

export function OpenedFilesContextMenu(props: {
  menu: OpenedFilesContextMenuState | null;
  onClose: () => void;
}) {
  const t = useTranslation();
  const remove = useRemoveOpenedFiles();
  const menu = props.menu;
  if (!menu) return null;
  const onSelect = () => {
    props.onClose();
    remove(menu.paths);
  };
  return (
    <AppSelectionDropdownMenu left={menu.left} onClose={props.onClose} top={menu.top}>
      {menu.paths ? (
        <AppSelectionDropdownMenuItem onClick={onSelect}>
          {t('desktop.externalLibrary.menu.removeFromList')}
        </AppSelectionDropdownMenuItem>
      ) : (
        <AppSelectionDropdownMenuItem onClick={onSelect}>
          {t('desktop.externalLibrary.menu.clearList')}
        </AppSelectionDropdownMenuItem>
      )}
    </AppSelectionDropdownMenu>
  );
}

export function openedRowContextMenu(
  row: Parameters<typeof resolveOpenedRowRemoval>[0],
  entriesByFolderId: Parameters<typeof resolveOpenedRowRemoval>[1],
  setMenu: (menu: OpenedFilesContextMenuState) => void
) {
  const removal = resolveOpenedRowRemoval(row, entriesByFolderId);
  if (!removal) return undefined;
  return (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setMenu({ left: event.clientX, paths: removal.paths, top: event.clientY });
  };
}
