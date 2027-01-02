import { useState } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { useTranslation } from '../../shared/localization/LocalizationProvider';
import { isManagedExternalLibraryFolder } from '../../shared/platform/externalLibraryBrowseModel';
import type { ExternalLibraryFolder } from '../../shared/platform/externalLibraryBrowseRepository';
import { canSelectExternalSourceFolderPath } from '../../shared/platform/externalSourceSettingsRepository';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../shared/platform/storage';

import { openExternalSetupContextMenu, type ExternalFolderContextMenuState } from './ExternalFolderContextMenu';
import type { ExternalLibrarySelection } from './externalLibraryBrowseModel';
import { ExternalLibrarySetupRow } from './ExternalLibrarySetupRow';

const SETUP_OPENED_KEY = APP_SETTINGS_STORAGE_KEYS.externalLibrarySetupOpened;

/** Offers the first folder connection until the user has opened it once or connected a folder. */
export function useExternalLibrarySetup(
  hasHeading: boolean,
  props: {
    folders: ExternalLibraryFolder[];
    isExternalViewOpen: boolean;
    onOpenExternalSelection: (selection: ExternalLibrarySelection) => void;
    selection: ExternalLibrarySelection;
  },
  setContextMenu: (menu: ExternalFolderContextMenuState) => void
) {
  const t = useTranslation();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [wasOpened, setWasOpened] = useState(() => getWhitelistedLocalStorageItem(SETUP_OPENED_KEY) === 'true');
  // Without a heading, the row of an empty section is the section's only label.
  const isSectionLabel = !hasHeading && props.folders.length === 0;
  // Opened files, Readwise and samples are not folders the user connected.
  const hasConnectedFolder = props.folders.some((folder) => !folder.isSample && !isManagedExternalLibraryFolder(folder));
  const isVisible = canSelectExternalSourceFolderPath() && !hasConnectedFolder && (isSectionLabel || !wasOpened);
  const openSetup = () => {
    props.onOpenExternalSelection({ kind: 'root' });
    setIsDialogOpen(true);
    setWasOpened(true);
    setWhitelistedLocalStorageItem(SETUP_OPENED_KEY, 'true');
  };
  const rows = isVisible ? [
    <ExternalLibrarySetupRow
      key="setup"
      depth={hasHeading ? 1 : 0}
      label={t(isSectionLabel ? 'desktop.externalLibrary.setupLabel' : 'desktop.externalLibrary.menu.connectFolder')}
      isSelected={isSectionLabel && props.isExternalViewOpen && props.selection.kind === 'root'}
      onContextMenu={(event) => openExternalSetupContextMenu(event, setContextMenu)}
      onOpenRoot={openSetup}
    />
  ] : [];
  return { closeDialog: () => setIsDialogOpen(false), isDialogOpen, rows };
}
