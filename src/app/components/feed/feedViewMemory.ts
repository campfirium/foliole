import type { FeedItemFilter } from '../../../../lib/core/feed/feedStore';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { parseLiteralUnion } from '../../../shared/lib/parseLiteralUnion';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

/** What the Feed view shows, so opening it again returns to the same scope, filter, order and post. */
export interface FeedViewMemory {
  currentId: string | null;
  filter: FeedItemFilter;
  groupName: string | null;
  sortDirection: 'asc' | 'desc';
  sourceId: string | null;
}

export const DEFAULT_FEED_VIEW_MEMORY: FeedViewMemory = {
  currentId: null,
  filter: 'unread',
  groupName: null,
  sortDirection: 'desc',
  sourceId: null
};

const FILTERS: FeedItemFilter[] = ['unread', 'all', 'saved'];

function optionalString(value: unknown) {
  return typeof value === 'string' && value ? value : null;
}

export function loadFeedViewMemory(): FeedViewMemory {
  try {
    const stored: unknown = JSON.parse(getWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedViewState) ?? 'null');
    if (!stored || typeof stored !== 'object') return DEFAULT_FEED_VIEW_MEMORY;
    const value = stored as Record<string, unknown>;
    const sourceId = optionalString(value.sourceId);
    return {
      currentId: optionalString(value.currentId),
      // The retired "ignored" view opens on all posts, where those posts now are.
      filter: value.filter === 'ignored' ? 'all' : parseLiteralUnion(value.filter, FILTERS) ?? DEFAULT_FEED_VIEW_MEMORY.filter,
      // A scope is either one subscription or one group, never both.
      groupName: sourceId ? null : optionalString(value.groupName),
      sortDirection: value.sortDirection === 'asc' ? 'asc' : 'desc',
      sourceId
    };
  } catch {
    return DEFAULT_FEED_VIEW_MEMORY;
  }
}

export function saveFeedViewMemory(memory: FeedViewMemory) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedViewState, JSON.stringify(memory));
}
