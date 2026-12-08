import type { FeedItem, FeedItemSummary, FeedSubscription } from '../core/feed/feedStore.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface FeedRefreshSummary {
  error: string | null;
  inserted: number;
  sourceId: string;
}

export interface NativeFeedCommandMap {
  [NATIVE_COMMANDS.listFeedSubscriptions]: { args: undefined; result: FeedSubscription[] };
  [NATIVE_COMMANDS.listFeedItems]: { args: { sourceId?: string }; result: FeedItemSummary[] };
  [NATIVE_COMMANDS.getFeedItem]: { args: { itemId: string }; result: FeedItem | null };
  [NATIVE_COMMANDS.addFeedSubscription]: {
    args: { allowPrivateNetwork?: boolean; url: string };
    result: { inserted: number; subscription: FeedSubscription };
  };
  [NATIVE_COMMANDS.refreshFeedSubscriptions]: { args: undefined; result: FeedRefreshSummary[] };
}
