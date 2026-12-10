import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../shared/platform/storage';

const RECENT_FOLDER_LIMIT = 5;
const storageKey = APP_SETTINGS_STORAGE_KEYS.moveFolderRecents;

export function readRecentMoveFolders(): string[] {
  try {
    const stored: unknown = JSON.parse(getWhitelistedLocalStorageItem(storageKey) ?? '[]');
    if (!Array.isArray(stored)) return [];
    return [...new Set(stored.filter((id): id is string => typeof id === 'string'))].slice(0, RECENT_FOLDER_LIMIT);
  } catch {
    return [];
  }
}

export function recordRecentMoveFolder(id: string) {
  const next = [id, ...readRecentMoveFolders().filter((folderId) => folderId !== id)].slice(0, RECENT_FOLDER_LIMIT);
  setWhitelistedLocalStorageItem(storageKey, JSON.stringify(next));
}
