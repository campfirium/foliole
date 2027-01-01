import type { CloudFetchingErrorKind } from '../core/feed/cloudFetchingRules.js';
import type { FeedLibrarySaveResult } from '../core/feed/feedLibrarySave.js';
import type { FeedRemoteSource } from '../core/feed/feedRemoteSources.js';
import type { FeedFetchSettings } from '../core/feed/feedSchedule.js';
import type { FeedItem, FeedItemFilter, FeedItemSummary, FeedSourceItemStats, FeedSubscription, FeedSubscriptionPatch } from '../core/feed/feedStore.js';
import type { OpmlFeedEntry } from '../core/feed/opml.js';
import type { WebPageLists } from '../core/feed/webListExtract.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

/** Either a subscription, or the post lists of a page that has no feed. */
export type FeedAddResult =
  | { created: boolean; inserted: number; subscription: FeedSubscription }
  | { webPage: WebPageLists & { url: string } };

export interface FeedRefreshSummary {
  error: string | null;
  inserted: number;
  sourceId: string;
}

/**
 * - `updated`: the post now carries the longer article.
 * - `not_longer`: the page held no more text than the post already had, or the same article; nothing changed.
 * - `in_library`: the post is saved, or its Topic is in trash, so fetching it again was refused.
 * - `blocked`: the site refused (401/403) or answered with a bot check.
 * - `rate_limited`: the site kept asking to wait (429).
 * - `failed`: anything else, with a message.
 * - `not_fetcher`: the post belongs to a subscription another computer fetches.
 */
export type FeedFullTextStatus = 'blocked' | 'failed' | 'in_library' | 'not_fetcher' | 'not_longer' | 'rate_limited' | 'updated';

export interface FeedFullTextResult {
  message: string | null;
  /** The custom rule covering the page, and whether it gave the article or found nothing. Absent without one. */
  rule?: { scope: string; status: 'applied' | 'missed' };
  status: FeedFullTextStatus;
}

/** `readwiseNodeId`: a Readwise import of the same article, so saving opens it instead. */
export interface FeedItemWithLibraryMatch extends FeedItem {
  readwiseNodeId: string | null;
  /** Where reading stopped on any device, as a share of the article height (0–1); null when never scrolled. */
  scrollRatio: number | null;
  /** This computer fetches the post's subscription, so it can fetch the full article. */
  fetchedHere: boolean;
  /** Automatic full text is on for the subscription here and not paused: opening a summary-only post fetches its article. */
  autoFullText: boolean;
}

export interface FeedImportSummary {
  added: number;
  existing: number;
  failed: { error: string; feedUrl: string; title: string }[];
  inserted: number;
}

/** The cloud buffer as the management page sees it; the token stays in the main process. */
export type CloudFetchingAction = 'connect' | 'upgrade' | 'disconnect' | 'delete';

export type CloudFetchingResponse = { promptId: string } & (
  { kind: 'account'; accountId: string } | { kind: 'subdomain'; subdomain: string }
);

export type CloudFetchingProgressEvent =
  | { stage: 'authorizing' | 'checking-account' | 'deploying' | 'verifying' | 'deleting' | 'collecting' }
  | { stage: 'needs-account'; promptId: string; accounts: { id: string; name: string }[] }
  | { stage: 'needs-subdomain'; promptId: string; issue?: 'subdomain-conflict' | 'workers-terms' | 'invalid-subdomain'; previous?: string };

export type CloudFetchingResult =
  | { status: 'completed'; view: CloudFetchingSettingsView; revocationFailed: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string; revocationFailed: boolean };

export interface CloudFetchingSettingsView {
  managed?: boolean;
  /** The last collection stopped with posts still waiting in the buffer; the next round goes on collecting. */
  backlog: boolean;
  /** Subscriptions the buffer keeps failing to fetch. */
  cloudFailingSourceIds: string[];
  enabled: boolean;
  hasToken: boolean;
  lastError: string | null;
  lastErrorKind: CloudFetchingErrorKind | null;
  lastReceived: number;
  /** The buffer's own last scheduled run, as of the last time this computer asked. */
  lastRunAt: string | null;
  lastSyncAt: string | null;
  /** On, and its last scheduled run is over two hours old. */
  stalled: boolean;
  /** The buffer's database is near full and stores nothing new until this computer collects. */
  storageFull: boolean;
  url: string;
}

/** Saving with the buffer on checks it answers first; a failed check saves nothing. */
export interface CloudFetchingSaveResult {
  failure: { kind: CloudFetchingErrorKind; message: string } | null;
  view: CloudFetchingSettingsView;
}

/** `token` replaces the stored one when given and not empty. */
export interface CloudFetchingSettingsInput {
  enabled: boolean;
  token?: string;
  url: string;
}

export interface CloudFetchingSyncSummary {
  error: string | null;
  errorKind: CloudFetchingErrorKind | null;
  inserted: number;
  received: number;
  status: 'disabled' | 'failed' | 'synced';
}

export interface FeedItemListArgs {
  filter?: FeedItemFilter;
  keepIds?: string[];
  /** How many posts to return; a page of FEED_LIST_PAGE_SIZE when left out. */
  limit?: number;
  /** Starts the list just after this post, see FeedItemListQuery. */
  after?: string;
  /** Reads on until this post is listed, see FeedItemListQuery. */
  through?: string;
  order?: 'asc' | 'desc';
  query?: string;
  sourceId?: string;
  groupName?: string;
}

export interface NativeFeedCommandMap {
  [NATIVE_COMMANDS.listFeedSubscriptions]: { args: undefined; result: FeedSubscription[] };
  /** Subscriptions other computers fetch, shown here without their addresses. */
  [NATIVE_COMMANDS.listFeedRemoteSources]: { args: undefined; result: FeedRemoteSource[] };
  /** Asks the fetching computer to hand over one subscription or all active remote subscriptions to this one. */
  [NATIVE_COMMANDS.requestFeedHandoff]: {
    args: { sourceId: string } | { all: true; fetcherDeviceKey?: string };
    result: number | null;
  };
  [NATIVE_COMMANDS.listFeedItems]: { args: FeedItemListArgs; result: FeedItemSummary[] };
  [NATIVE_COMMANDS.countFeedItemsBySource]: { args: undefined; result: Record<string, FeedSourceItemStats> };
  [NATIVE_COMMANDS.countUnreadFeedItems]: { args: undefined; result: Record<string, number> };
  [NATIVE_COMMANDS.setFeedItemState]: {
    args: { itemIds: string[]; value: boolean };
    result: string[];
  };
  /** `opened` records the open time; `scrollRatio` the reading position. Returns whether anything changed. */
  [NATIVE_COMMANDS.saveFeedItemProgress]: { args: { itemId: string; opened?: boolean; scrollRatio?: number }; result: boolean };
  [NATIVE_COMMANDS.markFeedItemsRead]: { args: Omit<FeedItemListArgs, 'keepIds'>; result: string[] };
  /** By the post's own id, or by the id of the library Topic it becomes when saved. */
  [NATIVE_COMMANDS.getFeedItem]: { args: { itemId: string } | { topicNodeId: string }; result: FeedItemWithLibraryMatch | null };
  [NATIVE_COMMANDS.saveFeedItemToLibrary]: { args: { itemId: string; textOnly?: boolean }; result: FeedLibrarySaveResult };
  /** Fetches the post's web page and replaces a shorter body with the article; fetcher only. */
  [NATIVE_COMMANDS.fetchFeedItemFullText]: { args: { itemId: string }; result: FeedFullTextResult };
  [NATIVE_COMMANDS.addFeedSubscription]: {
    args: { groupName?: string | null; url: string };
    result: FeedAddResult;
  };
  /** Without `sourceIds`, every subscription not backing off from failures. */
  [NATIVE_COMMANDS.refreshFeedSubscriptions]: { args: { sourceIds?: string[] } | undefined; result: FeedRefreshSummary[] };
  [NATIVE_COMMANDS.importFeedSubscriptions]: { args: { entries: OpmlFeedEntry[] }; result: FeedImportSummary };
  /** Null when the save dialog is cancelled. */
  [NATIVE_COMMANDS.exportFeedSubscriptions]: { args: undefined; result: { count: number; filePath: string } | null };
  [NATIVE_COMMANDS.updateFeedSubscription]: { args: { id: string; patch: FeedSubscriptionPatch }; result: FeedSubscription };
  [NATIVE_COMMANDS.removeFeedSubscription]: { args: { id: string }; result: null };
  /** The person has seen the subscription's gap notice; it stops showing. */
  [NATIVE_COMMANDS.dismissFeedGaps]: { args: { id: string }; result: null };
  [NATIVE_COMMANDS.loadFeedFetchSettings]: { args: undefined; result: FeedFetchSettings };
  [NATIVE_COMMANDS.saveFeedFetchSettings]: { args: FeedFetchSettings; result: FeedFetchSettings };
  [NATIVE_COMMANDS.loadCloudFetchingSettings]: { args: undefined; result: CloudFetchingSettingsView };
  [NATIVE_COMMANDS.saveCloudFetchingSettings]: { args: CloudFetchingSettingsInput; result: CloudFetchingSaveResult };
  /** Sends the subscription list and collects what the cloud buffer stored. */
  [NATIVE_COMMANDS.startCloudFetchingDeploy]: { args: { action: CloudFetchingAction }; result: CloudFetchingResult };
  [NATIVE_COMMANDS.respondCloudFetchingDeploy]: { args: CloudFetchingResponse; result: boolean };
  [NATIVE_COMMANDS.cancelCloudFetchingDeploy]: { args: undefined; result: boolean };
  [NATIVE_COMMANDS.syncCloudFetching]: { args: undefined; result: CloudFetchingSyncSummary };
}
