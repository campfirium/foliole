import { useSyncExternalStore } from 'react';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

export const FEED_TITLE_LINE_CHOICES = [1, 2, 3] as const;
/** 0 leaves the summary out of the list. */
export const FEED_SUMMARY_LINE_CHOICES = [0, 1, 2, 3, 4, 5, 6] as const;
const DEFAULT_LINES = 2;

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** A per-computer maximum line count for one part of a Feed list row. */
function lineCountPreference(key: string, choices: readonly number[]) {
  const read = () => {
    const stored = getWhitelistedLocalStorageItem(key);
    return choices.find((choice) => String(choice) === stored) ?? DEFAULT_LINES;
  };
  return {
    set(value: number) {
      setWhitelistedLocalStorageItem(key, String(value));
      listeners.forEach((listener) => listener());
    },
    useValue: () => useSyncExternalStore(subscribe, read, () => DEFAULT_LINES)
  };
}

export const feedTitleLines = lineCountPreference(APP_SETTINGS_STORAGE_KEYS.feedListTitleLines, FEED_TITLE_LINE_CHOICES);
export const feedSummaryLines = lineCountPreference(APP_SETTINGS_STORAGE_KEYS.feedListSummaryLines, FEED_SUMMARY_LINE_CHOICES);
