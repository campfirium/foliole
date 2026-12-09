import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

export type FeedListDensity = 'regular' | 'compact';

const KEY = APP_SETTINGS_STORAGE_KEYS.feedListDensity;
const listeners = new Set<() => void>();

/** How tall the Feed post rows are: regular shows a two-line opening and a thumbnail, compact one line and none. */
export function getFeedListDensity(): FeedListDensity {
  return getWhitelistedLocalStorageItem(KEY) === 'compact' ? 'compact' : 'regular';
}

export function setFeedListDensity(value: FeedListDensity) {
  setWhitelistedLocalStorageItem(KEY, value);
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFeedListDensity(): FeedListDensity {
  return useSyncExternalStore(subscribe, getFeedListDensity, () => 'regular' as const);
}
