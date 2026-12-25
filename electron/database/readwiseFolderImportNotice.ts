import { normalizeReadwiseSourceMode, READWISE_SOURCE_MODE_KEY } from '../../lib/core/import/readwiseSourceMode.js';

import { openDatabaseConnection } from './connection.js';
import { loadCurrentHostDesktopSources } from './desktopSources.js';
import { loadReadwiseHostAssignment, loadStoredReadwiseHost } from './readwiseHostAssignment.js';
import { loadReadwiseSourceCutover } from './readwiseSourceCutover.js';
import { writeReadwiseSourceMode } from './readwiseSourceMode.js';
import { loadJsonSetting } from './settingsStore.js';

/** `relay` left in storage means nobody has been told yet that the Obsidian folder import is gone. */
export function shouldShowReadwiseFolderImportNotice() {
  return loadUnannouncedRelayMode() !== null
    && loadReadwiseSourceCutover()?.status !== 'migration-in-progress'
    && hadEnabledFolderSource() && wasImportDevice();
}

/** API mode may have been enabled while the notice was open, so the stored value is read again here. */
export function dismissReadwiseFolderImportNotice(now = new Date().toISOString()) {
  openDatabaseConnection().driver.transaction((driver) => {
    const setting = loadUnannouncedRelayMode();
    if (setting) writeReadwiseSourceMode(driver, 'off', now, setting.completion);
  });
}

function loadUnannouncedRelayMode() {
  const stored = loadJsonSetting(READWISE_SOURCE_MODE_KEY);
  if (stored === null) return null;
  const setting = normalizeReadwiseSourceMode(stored);
  return setting.storedMode === 'relay' ? setting : null;
}

function hadEnabledFolderSource() {
  return loadCurrentHostDesktopSources('readwise').some((source) => {
    if (!source.root_path.trim()) return false;
    try { return (JSON.parse(source.type_settings_json) as { keepState?: unknown }).keepState === 'enabled'; }
    catch { return false; }
  });
}

/** Earlier versions chose the import computer by name only, which still tells who should read the notice. */
function wasImportDevice() {
  const assignment = loadReadwiseHostAssignment();
  if (!assignment.current_device_identity_key) return true;
  const owner = loadStoredReadwiseHost();
  return owner.deviceId ? owner.deviceId === assignment.current_device_identity_key
    : owner.hostName === assignment.current_host_name;
}
