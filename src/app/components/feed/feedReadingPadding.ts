import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

const KEY = APP_SETTINGS_STORAGE_KEYS.feedReadingInlinePadding;
const listeners = new Set<() => void>();

export const FEED_READING_PADDING_MIN = 0;
export const FEED_READING_PADDING_MAX = 160;
export const FEED_READING_PADDING_STEP = 4;
export const FEED_READING_PADDING_START = 24;

/** The Feed reader's own left/right margin in px, or null to follow Main (the stored value is absent or "follow"). */
export function getFeedReadingInlinePadding(): number | null {
  const stored = getWhitelistedLocalStorageItem(KEY);
  if (stored === null || stored === 'follow') return null;
  const parsed = Number(stored);
  if (!Number.isFinite(parsed)) return null;
  return Math.min(FEED_READING_PADDING_MAX, Math.max(FEED_READING_PADDING_MIN, Math.round(parsed)));
}

export function setFeedReadingInlinePadding(value: number | null) {
  setWhitelistedLocalStorageItem(KEY, value === null ? 'follow' : String(value));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useFeedReadingInlinePadding() {
  return useSyncExternalStore(subscribe, getFeedReadingInlinePadding, () => null);
}

/**
 * CSS for the Feed reader. A set margin never takes more than 12% of the reader's width on each side,
 * so a narrow window falls back to a smaller margin instead of squeezing the text; the content
 * width setting stays Main's and is not touched here.
 */
export function feedReadingPaddingStyle(padding: number | null) {
  if (padding === null) return undefined;
  return { '--document-content-inline-padding': `min(${padding}px, 12cqw)` } as Record<string, string>;
}
