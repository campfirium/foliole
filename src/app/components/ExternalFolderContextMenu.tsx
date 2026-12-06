import type { MouseEvent as ReactMouseEvent } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  cancelRuntimeExternalFolderScan,
  useRuntimeExternalFolderScans
} from '../../shared/platform/external/externalFolderScanRepository';
import {
  AppSelectionDropdownMenu,
  AppSelectionDropdownMenuItem
} from '../../shared/ui';

export type ExternalFolderContextMenuState =
  | { folderId: string; kind: 'folder'; left: number; top: number }
  | { kind: 'setup'; left: number; top: number };

export function openExternalSetupContextMenu(
  event: ReactMouseEvent<HTMLButtonElement>,
  setContextMenu: (menu: ExternalFolderContextMenuState) => void
) {
  event.preventDefault();
  setContextMenu({ kind: 'setup', left: event.clientX, top: event.clientY });
}

export function openExternalFolderContextMenu(
  event: ReactMouseEvent<HTMLButtonElement>,
  folderId: string,
  setContextMenu: (menu: ExternalFolderContextMenuState) => void
) {
  event.preventDefault();
  setContextMenu({ folderId, kind: 'folder', left: event.clientX, top: event.clientY });
}

export function ExternalFolderContextMenu(props: {
  menu: ExternalFolderContextMenuState | null;
  onChangeFolder?: (folderId: string) => void;
  onClose: () => void;
  onConnectFolder?: () => void;
  onRemoveFolder?: (folderId: string) => void;
  onRescanFolder?: (folderId: string) => void;
}) {
  const t = useTranslation();
  const scans = useRuntimeExternalFolderScans();
  if (!props.menu) return null;
  const folderId = props.menu.kind === 'folder' ? props.menu.folderId : null;
  if (!folderId && !props.onConnectFolder) return null;
  return (
    <AppSelectionDropdownMenu left={props.menu.left} onClose={props.onClose} top={props.menu.top}>
      {folderId ? (
        <>
          {props.onConnectFolder ? (
            <AppSelectionDropdownMenuItem onClick={() => runMenuAction(props.onConnectFolder, props.onClose)}>
              {t('desktop.externalLibrary.menu.addFolder')}
            </AppSelectionDropdownMenuItem>
          ) : null}
          <AppSelectionDropdownMenuItem onClick={() => runMenuAction(() => props.onChangeFolder?.(folderId), props.onClose)}>
            {t('desktop.externalLibrary.menu.changeFolder')}
          </AppSelectionDropdownMenuItem>
          {scans.has(folderId) ? (
            <AppSelectionDropdownMenuItem onClick={() => runMenuAction(() => stopExternalFolderScan(folderId), props.onClose)}>
              {t('desktop.externalLibrary.menu.stopScan')}
            </AppSelectionDropdownMenuItem>
          ) : (
            <AppSelectionDropdownMenuItem onClick={() => runMenuAction(() => props.onRescanFolder?.(folderId), props.onClose)}>
              {t('desktop.externalLibrary.menu.rescan')}
            </AppSelectionDropdownMenuItem>
          )}
          <AppSelectionDropdownMenuItem onClick={() => runMenuAction(() => props.onRemoveFolder?.(folderId), props.onClose)}>
            {t('desktop.externalLibrary.menu.removeFolder')}
          </AppSelectionDropdownMenuItem>
        </>
      ) : (
        <AppSelectionDropdownMenuItem onClick={() => runMenuAction(props.onConnectFolder, props.onClose)}>
          {t('desktop.externalLibrary.menu.connectFolder')}
        </AppSelectionDropdownMenuItem>
      )}
    </AppSelectionDropdownMenu>
  );
}

function runMenuAction(action: (() => void) | undefined, onClose: () => void) {
  onClose();
  action?.();
}

function stopExternalFolderScan(folderId: string) {
  void cancelRuntimeExternalFolderScan(folderId)
    .catch((error) => console.error('Failed to stop the external folder scan', error));
}
