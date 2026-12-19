import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { isPrivateNetworkFeedUrl } from '../../lib/core/feed/cloudFetchingRules.js';
import { feedAddressVariants } from '../../lib/core/feed/feedAddressAliases.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  type FeedSubscription, getFeedSubscription, ingestFeedItems, listFeedSubscriptions, moveFeedSubscription,
  readFeedAllowPrivateNetwork, recordFeedFetchOutcome, updateFeedSubscription
} from '../../lib/core/feed/feedStore.js';
import { readFeedFetcherIdentity } from '../../lib/core/feed/feedSubscriptions.js';
import { feedUrlFingerprint } from '../../lib/core/feed/feedSyncPayloads.js';
import { type FeedResponseResult, WEB_LIST_EMPTY_MESSAGE } from '../../lib/core/feed/processFeedResponse.js';
import { webListAddress, webListFragment, webListRuleOf } from '../../lib/core/feed/webListRule.js';
import { keepLastWebPage } from '../import/keptWebPage.js';

import { FeedStatusError, type FeedOkResponse } from './feedDiscovery.js';
import { FEED_REFRESH_INTERVAL_MS, type FeedFetcherDeps, storeNewFeedSubscription } from './feedFetcher.js';
import { FeedHttpError, requestFeed } from './feedHttp.js';

type Feed = Extract<FeedResponseResult, { kind: 'feed' }>;

/** Why a page gave no list of posts. */
export interface WebListFailure {
  httpStatus: number | null;
  kind: 'failed';
  message: string;
  reason: 'no_posts' | 'unreachable' | 'unreadable';
}

const keptPage = keepLastWebPage<FeedOkResponse>();
export const releaseInspectedWebList = keptPage.release;

function describeFailure(error: unknown): WebListFailure {
  const message = error instanceof Error ? error.message : String(error);
  const httpStatus = error instanceof FeedStatusError ? error.status : null;
  const unreachable = httpStatus !== null || error instanceof FeedHttpError;
  return { httpStatus, kind: 'failed', message, reason: unreachable ? 'unreachable' : message === WEB_LIST_EMPTY_MESSAGE ? 'no_posts' : 'unreadable' };
}

/** Asks for the page the way a subscription to it does. */
async function fetchPage(deps: FeedFetcherDeps, url: string) {
  const allowLocal = await deps.withDatabase(readFeedAllowPrivateNetwork);
  const response = await requestFeed(deps.fetch, { allowPrivateNetwork: allowLocal && isPrivateNetworkFeedUrl(url), url }, (deps.now ?? Date.now)());
  if (response.kind === 'http-error') throw new FeedStatusError(response.status);
  if (response.kind !== 'ok') throw new FeedHttpError('The page returned no content.');
  return response;
}

function readPage(deps: FeedFetcherDeps, response: FeedOkResponse, webList: string | null) {
  return deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl, webList });
}

/**
 * What subscribing to a page would give: the posts a selector picks or, without one, the lists found
 * automatically. Writes nothing.
 */
export async function inspectWebList(deps: FeedFetcherDeps, url: string, links: string | null) {
  try {
    let response = keptPage.read(url);
    if (!response) {
      response = await fetchPage(deps, url);
      keptPage.keep(url, response);
    }
    return { finalUrl: response.finalUrl, kind: 'read' as const, parsed: await readPage(deps, response, links) };
  } catch (error) {
    return describeFailure(error);
  }
}

export type WebListSaveOutcome =
  | WebListFailure
  | { created: boolean; inserted: number; kind: 'saved'; postCount: number; subscription: FeedSubscription }
  | { kind: 'other-computer' | 'taken' | 'unknown-subscription' }
  | { kind: 'several'; subscriptions: FeedSubscription[] };

/** The address of the page or feed itself, without the rule of a list. */
function pageOf({ feedUrl }: FeedSubscription) {
  return feedUrl.slice(0, feedUrl.length - webListFragment(feedUrl).length);
}

/** The subscriptions to any of these pages, and every address the pages go by. */
export function subscriptionsToPages(sqlite: DatabaseMigrationTarget, urls: string[]) {
  const addresses = urls.flatMap((page) => {
    const url = new URL(page);
    url.hash = '';
    return feedAddressVariants(url.toString());
  });
  return { addresses, subscriptions: listFeedSubscriptions(sqlite).filter((subscription) => addresses.includes(pageOf(subscription))) };
}

/** Whether another computer follows this page, which then decides what its posts are. */
function isFollowedElsewhere(sqlite: DatabaseMigrationTarget, addresses: string[]) {
  const prints = [...new Set(addresses.map(feedUrlFingerprint))];
  const { deviceKey } = readFeedFetcherIdentity(sqlite);
  return sqlite.prepare(`SELECT 1 FROM feed.feed_sources WHERE url_fingerprint IN (${prints.map(() => '?').join(', ')})
    AND fetcher_device_key IS NOT NULL AND fetcher_device_key IS NOT ? LIMIT 1`).all(...prints, deviceKey).length > 0;
}

function changeSubscription(
  deps: FeedFetcherDeps, sqlite: DatabaseMigrationTarget, current: FeedSubscription, links: string, feed: Feed, response: FeedOkResponse
): WebListSaveOutcome {
  const now = (deps.now ?? Date.now)();
  const at = new Date(now).toISOString();
  // Only the rule changes: the page keeps its address unless it has moved for good.
  const feedUrl = webListAddress(response.movedTo ?? pageOf(current), links);
  const changed = current.feedUrl !== feedUrl;
  if (changed && !moveFeedSubscription(sqlite, current.id, feedUrl, at)) return { kind: 'taken' };
  // Like a new list: its posts only carry titles and links. One already followed as a list keeps the user's choice.
  if (!webListRuleOf(current.feedUrl)) updateFeedSubscription(sqlite, current.id, { autoFullText: true }, at);
  // Another list starts like a new subscription: its newest posts only.
  const inserted = ingestFeedItems(sqlite, { firstFetch: changed, items: feed.items, now: at, siteName: current.title, sourceId: current.id });
  recordFeedFetchOutcome(sqlite, current.id, {
    at, error: null, etag: response.etag, lastModified: response.lastModified,
    nextFetchAt: new Date(now + FEED_REFRESH_INTERVAL_MS).toISOString(), siteUrl: feed.siteUrl
  });
  if (inserted.length > 0) deps.onInserted?.(current.id, inserted);
  return { created: false, inserted: inserted.length, kind: 'saved', postCount: feed.items.length, subscription: getFeedSubscription(sqlite, current.id)! };
}

/**
 * Follows the links a selector picks on a page: changes the subscription this page has, which keeps its id
 * and posts, or adds one. Nothing is saved when the selector finds no post now. Runs in the fetch queue, so
 * that no refresh under the old rule finishes after it.
 */
export async function saveWebListRule(
  deps: FeedFetcherDeps,
  input: { links: string; subscriptionId: string | null; url: string }
): Promise<WebListSaveOutcome> {
  let feed: Feed;
  let response: FeedOkResponse;
  try {
    response = await fetchPage(deps, input.url);
    feed = await readPage(deps, response, input.links) as Feed;
  } catch (error) {
    return describeFailure(error);
  }
  const inputUrl = webListAddress(input.url, input.links);
  return deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    const { addresses: pages, subscriptions: onPage } = subscriptionsToPages(sqlite, [input.url, response.finalUrl]);
    const picked = input.subscriptionId ? onPage.filter(({ id }) => id === input.subscriptionId) : onPage;
    if (picked.length > 1) return { kind: 'several', subscriptions: picked };
    if (picked[0]) return changeSubscription(deps, sqlite, picked[0], input.links, feed, response);
    if (input.subscriptionId) return { kind: 'unknown-subscription' };
    if (isFollowedElsewhere(sqlite, pages)) return { kind: 'other-computer' };
    const feedUrl = webListAddress(response.movedTo ?? input.url, input.links);
    return { ...storeNewFeedSubscription(deps, sqlite, { feed, feedUrl, inputUrl, response }), kind: 'saved', postCount: feed.items.length };
  });
}
