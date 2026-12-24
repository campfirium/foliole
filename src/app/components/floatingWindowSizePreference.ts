import { APP_SETTINGS_STORAGE_KEYS } from '../../shared/config/appSettings';
import {
  getWhitelistedLocalStorageItem,
  setWhitelistedLocalStorageItem
} from '../../shared/platform/storage';

import { getDefaultFloatingWindowSize, type FloatingWindowSize } from './floatingWindowGeometry';

export type FloatingWindowSizeKey = 'externalDocumentPreviewPanelSize' | 'linkPanelSize';

/** The size the last window of this kind was left at. */
export function loadFloatingWindowSize(key: FloatingWindowSizeKey, viewport: FloatingWindowSize): FloatingWindowSize {
  const fallback = getDefaultFloatingWindowSize(viewport);
  const raw = getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS[key]);
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw) as Partial<FloatingWindowSize> | null;
    if (!Number.isFinite(parsed?.width) || !Number.isFinite(parsed?.height)) return fallback;
    return { height: parsed!.height!, width: parsed!.width! };
  } catch {
    return fallback;
  }
}

export function saveFloatingWindowSize(key: FloatingWindowSizeKey, size: FloatingWindowSize) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS[key], JSON.stringify({ height: size.height, width: size.width }));
}
