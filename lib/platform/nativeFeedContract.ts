import type { FeedLibrarySaveResult } from '../core/feed/feedLibrarySave.js';
import type { FeedFetchSettings } from '../core/feed/feedSchedule.js';
import type { FeedItem, FeedItemFilter, FeedItemSummary, FeedSubscription, FeedSubscriptionPatch } from '../core/feed/feedStore.js';
import type { OpmlFeedEntry } from '../core/feed/opml.js';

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

export interface FeedImportSummary {
  added: number;
  existing: number;
  failed: { error: string; feedUrl: string; title: string }[];
  inserted: number;
}

export interface FeedItemListArgs {
  filter?: FeedItemFilter;
  keepIds?: string[];
  query?: string;
  sourceId?: string;
  groupName?: string;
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
    args: { allowPrivateNetwork?: boolean; groupName?: string | null; url: string };
    result: { created: boolean; inserted: number; subscription: FeedSubscription };
  };
  /** Without `sourceIds`, every subscription not backing off from failures. */
  [NATIVE_COMMANDS.refreshFeedSubscriptions]: { args: { sourceIds?: string[] } | undefined; result: FeedRefreshSummary[] };
  [NATIVE_COMMANDS.importFeedSubscriptions]: { args: { entries: OpmlFeedEntry[] }; result: FeedImportSummary };
  /** Null when the save dialog is cancelled. */
  [NATIVE_COMMANDS.exportFeedSubscriptions]: { args: undefined; result: { count: number; filePath: string } | null };
  [NATIVE_COMMANDS.updateFeedSubscription]: { args: { id: string; patch: FeedSubscriptionPatch }; result: FeedSubscription };
  [NATIVE_COMMANDS.removeFeedSubscription]: { args: { id: string }; result: null };
  [NATIVE_COMMANDS.loadFeedFetchSettings]: { args: undefined; result: FeedFetchSettings };
  [NATIVE_COMMANDS.saveFeedFetchSettings]: { args: FeedFetchSettings; result: FeedFetchSettings };
}
