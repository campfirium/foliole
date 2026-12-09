import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

const KEY = APP_SETTINGS_STORAGE_KEYS.feedRailUnreadDot;
const listeners = new Set<() => void>();

/** Whether the rail's Feed button shows its unread dot; on unless turned off. */
export function getFeedRailUnreadDot() {
  return getWhitelistedLocalStorageItem(KEY) !== 'false';
}

export function setFeedRailUnreadDot(value: boolean) {
  setWhitelistedLocalStorageItem(KEY, value ? 'true' : 'false');
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFeedRailUnreadDot() {
  return useSyncExternalStore(subscribe, getFeedRailUnreadDot, () => true);
}
