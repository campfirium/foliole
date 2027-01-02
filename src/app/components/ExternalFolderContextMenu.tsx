import { useContext, type MouseEvent as ReactMouseEvent } from 'react';

import { useTranslation } from '../../shared/localization/LocalizationProvider';
import {
  cancelRuntimeExternalFolderScan,
  useRuntimeExternalFolderScans
} from '../../shared/platform/external/externalFolderScanRepository';
import {
  AppSelectionDropdownMenu,
  AppSelectionDropdownMenuItem
} from '../../shared/ui';

import { ExternalFolderSettingsActionContext } from './externalFolderSettingsActionContext';

export type ExternalFolderContextMenuState =
  | { folderId: string; kind: 'folder'; left: number; top: number }
  | { kind: 'heading'; left: number; top: number }
  | { kind: 'setup'; left: number; top: number };

export function openExternalHeadingContextMenu(
  event: ReactMouseEvent<HTMLButtonElement>,
  setContextMenu: (menu: ExternalFolderContextMenuState) => void
) {
  event.preventDefault();
  setContextMenu({ kind: 'heading', left: event.clientX, top: event.clientY });
}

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

/** Connecting a folder also means choosing its attachments and exclusions, so the heading leads to settings. */
function ExternalHeadingContextMenu({ left, onClose, top }: { left: number; onClose: () => void; top: number }) {
  const t = useTranslation();
  const openSettings = useContext(ExternalFolderSettingsActionContext);
  if (!openSettings) return null;
  return (
    <AppSelectionDropdownMenu left={left} onClose={onClose} top={top}>
      <AppSelectionDropdownMenuItem onClick={() => runMenuAction(openSettings, onClose)}>
        {t('desktop.externalLibrary.menu.settings')}
      </AppSelectionDropdownMenuItem>
    </AppSelectionDropdownMenu>
  );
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
  if (props.menu.kind === 'heading') {
    return <ExternalHeadingContextMenu left={props.menu.left} onClose={props.onClose} top={props.menu.top} />;
  }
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
