import type { FeedLibrarySaveResult } from '../core/feed/feedLibrarySave.js';
import type { FeedItem, FeedItemFilter, FeedItemSummary, FeedSubscription } from '../core/feed/feedStore.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface FeedRefreshSummary {
  error: string | null;
  inserted: number;
  sourceId: string;
}

/** `readwiseNodeId`: a Readwise import of the same article, so saving opens it instead. */
export interface FeedItemWithLibraryMatch extends FeedItem {
  readwiseNodeId: string | null;
}

export interface FeedItemListArgs {
  filter?: FeedItemFilter;
  keepIds?: string[];
  query?: string;
  sourceId?: string;
}

export interface NativeFeedCommandMap {
  [NATIVE_COMMANDS.listFeedSubscriptions]: { args: undefined; result: FeedSubscription[] };
  [NATIVE_COMMANDS.listFeedItems]: { args: FeedItemListArgs; result: FeedItemSummary[] };
  [NATIVE_COMMANDS.countUnreadFeedItems]: { args: undefined; result: Record<string, number> };
  [NATIVE_COMMANDS.setFeedItemState]: {
    args: { field: 'read' | 'ignored'; itemIds: string[]; value: boolean };
    result: string[];
  };
  [NATIVE_COMMANDS.markFeedItemsRead]: { args: Omit<FeedItemListArgs, 'keepIds'>; result: string[] };
  [NATIVE_COMMANDS.getFeedItem]: { args: { itemId: string }; result: FeedItemWithLibraryMatch | null };
  [NATIVE_COMMANDS.saveFeedItemToLibrary]: { args: { itemId: string }; result: FeedLibrarySaveResult };
  [NATIVE_COMMANDS.addFeedSubscription]: {
    args: { allowPrivateNetwork?: boolean; url: string };
    result: { inserted: number; subscription: FeedSubscription };
  };
  [NATIVE_COMMANDS.refreshFeedSubscriptions]: { args: undefined; result: FeedRefreshSummary[] };
}
