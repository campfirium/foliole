import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

export const FEED_TITLE_LINE_CHOICES = [1, 2, 3] as const;
/** 0 leaves the summary out of the list. */
export const FEED_SUMMARY_LINE_CHOICES = [0, 1, 2, 3, 4, 5, 6] as const;
const DEFAULT_LINES = 2;
export const FEED_TITLE_FONT_SIZE_CHOICES = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22] as const;
export const FEED_SUMMARY_FONT_SIZE_CHOICES = [12, 13, 14, 15, 16, 17, 18, 19, 20] as const;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A per-computer number for one part of a Feed list row: maximum lines or text size. */
function rowPreference(key: string, choices: readonly number[], fallback = DEFAULT_LINES) {
  const read = () => {
    const stored = getWhitelistedLocalStorageItem(key);
    return choices.find((choice) => String(choice) === stored) ?? fallback;
  };
  return {
    set(value: number) {
      setWhitelistedLocalStorageItem(key, String(value));
      listeners.forEach((listener) => listener());
    },
    useValue: () => useSyncExternalStore(subscribe, read, () => fallback)
  };
}

export const feedTitleLines = rowPreference(APP_SETTINGS_STORAGE_KEYS.feedListTitleLines, FEED_TITLE_LINE_CHOICES);
export const feedSummaryLines = rowPreference(APP_SETTINGS_STORAGE_KEYS.feedListSummaryLines, FEED_SUMMARY_LINE_CHOICES);
export const feedTitleFontSize = rowPreference(APP_SETTINGS_STORAGE_KEYS.feedListTitleFontSize, FEED_TITLE_FONT_SIZE_CHOICES, 16);
export const feedSummaryFontSize = rowPreference(APP_SETTINGS_STORAGE_KEYS.feedListSummaryFontSize, FEED_SUMMARY_FONT_SIZE_CHOICES, 14);
