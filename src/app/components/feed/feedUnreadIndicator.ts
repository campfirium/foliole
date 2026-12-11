import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

export type FeedUnreadIndicator = 'dim' | 'dot';

const KEY = APP_SETTINGS_STORAGE_KEYS.feedRailUnreadDot;
const listeners = new Set<() => void>();

// Preserve the previous setting's dimming preference.
function getFeedUnreadIndicator(): FeedUnreadIndicator {
  return getWhitelistedLocalStorageItem(KEY) === 'false' ? 'dot' : 'dim';
}

export function setFeedUnreadIndicator(value: FeedUnreadIndicator) {
  setWhitelistedLocalStorageItem(KEY, value === 'dim' ? 'true' : 'false');
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFeedUnreadIndicator() {
  return useSyncExternalStore(subscribe, getFeedUnreadIndicator, () => 'dim' as const);
}
