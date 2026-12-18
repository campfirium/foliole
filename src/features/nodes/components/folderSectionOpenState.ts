import { useCallback, useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  RUNTIME_APP_SETTINGS_SAVED_EVENT,
  setWhitelistedLocalStorageItem
} from '../../../shared/platform/storage';

/**
 * Sidebar sections open and close on their own, apart from the folders inside them:
 * only the section's own row changes this state, and it is remembered across restarts.
 */
const DEFAULT_OPEN = { dive: false, external: false, feeds: false, home: true, virtual: false };
export type FolderSectionId = keyof typeof DEFAULT_OPEN;

const changedEvent = 'foliole:folder-section-open-changed';
const storageKey = APP_SETTINGS_STORAGE_KEYS.folderSectionsOpen;

function readStored(): Partial<Record<FolderSectionId, unknown>> {
  try {
    const parsed = JSON.parse(getWhitelistedLocalStorageItem(storageKey) ?? '{}') as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function isFolderSectionOpen(id: FolderSectionId) {
  const stored = readStored()[id];
  return typeof stored === 'boolean' ? stored : DEFAULT_OPEN[id];
}

export function setFolderSectionOpen(id: FolderSectionId, open: boolean) {
  setWhitelistedLocalStorageItem(storageKey, JSON.stringify({ ...readStored(), [id]: open }));
  window.dispatchEvent(new Event(changedEvent));
}

function subscribe(listener: () => void) {
  const events = [changedEvent, 'storage', RUNTIME_APP_SETTINGS_SAVED_EVENT];
  events.forEach((event) => window.addEventListener(event, listener));
  return () => events.forEach((event) => window.removeEventListener(event, listener));
}

export function useFolderSectionOpen(id: FolderSectionId) {
  const open = useSyncExternalStore(subscribe, () => isFolderSectionOpen(id));
  const toggle = useCallback(() => setFolderSectionOpen(id, !isFolderSectionOpen(id)), [id]);
  return [open, toggle] as const;
}
