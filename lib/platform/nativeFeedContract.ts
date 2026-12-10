import type { FeedBufferErrorKind } from '../core/feed/feedBufferRules.js';
import type { FeedLibrarySaveResult } from '../core/feed/feedLibrarySave.js';
import type { FeedRemoteSource } from '../core/feed/feedRemoteSources.js';
import type { FeedFetchSettings } from '../core/feed/feedSchedule.js';
import type { FeedItem, FeedItemFilter, FeedItemSummary, FeedSourceItemStats, FeedSubscription, FeedSubscriptionPatch } from '../core/feed/feedStore.js';
import type { OpmlFeedEntry } from '../core/feed/opml.js';

import { NATIVE_COMMANDS } from './nativeCommands.js';

export interface FeedRefreshSummary {
  error: string | null;
  inserted: number;
  sourceId: string;
}

/**
 * - `updated`: the post now carries the longer article.
 * - `not_longer`: the page held no more text than the post already had; nothing changed.
 * - `blocked`: the site refused (401/403) or answered with a bot check.
 * - `rate_limited`: the site kept asking to wait (429).
 * - `failed`: anything else, with a message.
 * - `not_fetcher`: the post belongs to a subscription another computer fetches.
 */
export type FeedFullTextStatus = 'blocked' | 'failed' | 'not_fetcher' | 'not_longer' | 'rate_limited' | 'updated';

export interface FeedFullTextResult {
  message: string | null;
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
export type FeedBufferCloudAction = 'connect' | 'upgrade' | 'disconnect' | 'delete';

export type FeedBufferCloudResponse = { promptId: string } & (
  { kind: 'account'; accountId: string } | { kind: 'subdomain'; subdomain: string }
);

export type FeedBufferCloudProgressEvent =
  | { stage: 'authorizing' | 'checking-account' | 'deploying' | 'verifying' | 'deleting' | 'collecting' }
  | { stage: 'needs-account'; promptId: string; accounts: { id: string; name: string }[] }
  | { stage: 'needs-subdomain'; promptId: string; issue?: 'subdomain-conflict' | 'workers-terms' | 'invalid-subdomain'; previous?: string };

export type FeedBufferCloudResult =
  | { status: 'completed'; view: FeedBufferSettingsView; revocationFailed: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string; revocationFailed: boolean };

export interface FeedBufferSettingsView {
  managed?: boolean;
  /** The last collection stopped with posts still waiting in the buffer; the next round goes on collecting. */
  backlog: boolean;
  /** Subscriptions the buffer keeps failing to fetch. */
  cloudFailingSourceIds: string[];
  enabled: boolean;
  hasToken: boolean;
  lastError: string | null;
  lastErrorKind: FeedBufferErrorKind | null;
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
export interface FeedBufferSaveResult {
  failure: { kind: FeedBufferErrorKind; message: string } | null;
  view: FeedBufferSettingsView;
}

/** `token` replaces the stored one when given and not empty. */
export interface FeedBufferSettingsInput {
  enabled: boolean;
  token?: string;
  url: string;
}

export interface FeedBufferSyncSummary {
  error: string | null;
  errorKind: FeedBufferErrorKind | null;
  inserted: number;
  received: number;
  status: 'disabled' | 'failed' | 'synced';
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
    args: { field: 'read' | 'ignored'; itemIds: string[]; value: boolean };
    result: string[];
  };
  /** `opened` records the open time; `scrollRatio` the reading position. Returns whether anything changed. */
  [NATIVE_COMMANDS.saveFeedItemProgress]: { args: { itemId: string; opened?: boolean; scrollRatio?: number }; result: boolean };
  [NATIVE_COMMANDS.markFeedItemsRead]: { args: Omit<FeedItemListArgs, 'keepIds'>; result: string[] };
  [NATIVE_COMMANDS.getFeedItem]: { args: { itemId: string }; result: FeedItemWithLibraryMatch | null };
  [NATIVE_COMMANDS.saveFeedItemToLibrary]: { args: { itemId: string; textOnly?: boolean }; result: FeedLibrarySaveResult };
  /** Fetches the post's web page and replaces a shorter body with the article; fetcher only. */
  [NATIVE_COMMANDS.fetchFeedItemFullText]: { args: { itemId: string }; result: FeedFullTextResult };
  [NATIVE_COMMANDS.addFeedSubscription]: {
    args: { groupName?: string | null; url: string };
    result: { created: boolean; inserted: number; subscription: FeedSubscription };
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
  [NATIVE_COMMANDS.loadFeedBufferSettings]: { args: undefined; result: FeedBufferSettingsView };
  [NATIVE_COMMANDS.saveFeedBufferSettings]: { args: FeedBufferSettingsInput; result: FeedBufferSaveResult };
  /** Sends the subscription list and collects what the cloud buffer stored. */
  [NATIVE_COMMANDS.startFeedBufferCloudDeploy]: { args: { action: FeedBufferCloudAction }; result: FeedBufferCloudResult };
  [NATIVE_COMMANDS.respondFeedBufferCloudDeploy]: { args: FeedBufferCloudResponse; result: boolean };
  [NATIVE_COMMANDS.cancelFeedBufferCloudDeploy]: { args: undefined; result: boolean };
  [NATIVE_COMMANDS.syncFeedBuffer]: { args: undefined; result: FeedBufferSyncSummary };
}
