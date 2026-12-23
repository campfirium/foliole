import type { FeedItemFilter } from '../../../../lib/core/feed/feedStore';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';
import { parseLiteralUnion } from '../../../shared/lib/parseLiteralUnion';
import { getWhitelistedLocalStorageItem, setWhitelistedLocalStorageItem } from '../../../shared/platform/storage';

import { isFeedEnteredToRead } from './feedViewStore';

/** What the Feed view shows, so opening it again returns to the same scope, filter, order and post. */
export interface FeedViewMemory {
  currentId: string | null;
  filter: FeedItemFilter;
  /** The open post was read to its end, so entering Feed again moves on instead of returning to it. */
  finished: boolean;
  groupName: string | null;
  sortDirection: 'asc' | 'desc';
  sourceId: string | null;
}

export const DEFAULT_FEED_VIEW_MEMORY: FeedViewMemory = {
  currentId: null,
  filter: 'unread',
  finished: false,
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
      finished: value.finished === true,
      // A scope is either one subscription or one group, never both.
      groupName: sourceId ? null : optionalString(value.groupName),
      sortDirection: value.sortDirection === 'asc' ? 'asc' : 'desc',
      sourceId
    };
  } catch {
    return DEFAULT_FEED_VIEW_MEMORY;
  }
}

function store(memory: FeedViewMemory) {
  setWhitelistedLocalStorageItem(APP_SETTINGS_STORAGE_KEYS.feedViewState, JSON.stringify(memory));
}

/** Whether the post was read to its end is kept only while that post stays the open one. */
export function saveFeedViewMemory(memory: Omit<FeedViewMemory, 'finished'>) {
  const stored = loadFeedViewMemory();
  store({ ...memory, finished: stored.finished && stored.currentId === memory.currentId });
}

/** Records for the remembered post whether it was read to its end; any other post is ignored. */
export function setFeedPostFinished(itemId: string, finished: boolean) {
  const stored = loadFeedViewMemory();
  if (stored.currentId === itemId && stored.finished !== finished) store({ ...stored, finished });
}

/** Entering Feed returns to a post not read to its end; after a finished one it moves on like the all-posts key. */
export function loadFeedStart(remember: boolean) {
  const memory = remember ? loadFeedViewMemory() : DEFAULT_FEED_VIEW_MEMORY;
  const moveOn = remember && memory.finished && isFeedEnteredToRead();
  return moveOn ? { ...memory, groupName: null, moveOn, sourceId: null } : { ...memory, moveOn };
}
