import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { isPrivateNetworkFeedUrl } from '../../lib/core/feed/cloudFetchingRules.js';
import { classifyFeedFailure } from '../../lib/core/feed/feedFailure.js';
import { detectFeedGap, earliestFeedItemDate, hasKnownFeedItem, recordFeedGap } from '../../lib/core/feed/feedGaps.js';
import { compactFeedItemsInBatches } from '../../lib/core/feed/feedRetention.js';
import { isFeedSubscriptionBackingOff } from '../../lib/core/feed/feedSchedule.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  FEED_FETCH_ITEM_LIMIT,
  findKnownFeedSubscription,
  getFeedSubscription,
  hasSeenFeedItems,
  ingestFeedItems,
  insertFeedSubscription,
  listFeedSubscriptions,
  moveFeedSubscription,
  readFeedAllowPrivateNetwork,
  recordFeedFetchOutcome,
  rememberFeedAddress,
  updateFeedSubscription,
  type FeedSubscription
} from '../../lib/core/feed/feedStore.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';
import { webListAddress, webListRuleOf } from '../../lib/core/feed/webListRule.js';

import { describeHttpStatus, FeedSubscriptionError, findMovedFeed, sniffFeed, type FeedOkResponse } from './feedDiscovery.js';
import { createFeedBackfillBudget, pageBackForGap, type FeedBackfillBudget } from './feedGapBackfill.js';
import { FeedHttpError, requestFeed, type FeedFetch } from './feedHttp.js';
import { refreshFeedIcon } from './feedIconFetch.js';
import { loadSubscribableFeed } from './feedSubscribableFeed.js';

export const FEED_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const FEED_MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;

export interface FeedFetcherDeps {
  fetch: FeedFetch;
  now?: () => number;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
  /** Runs a short database step while holding the library connection. */
  withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>;
  sidecarPath: () => string;
  /** Waits between older pages read to close a gap; tests pass a quicker one. */
  sleep?: (ms: number) => Promise<void>;
  /** Also look for each subscription's site icon after a fetch. */
  lookupIcons?: boolean;
  /** New posts were stored for a subscription, newest first. */
  onInserted?: (sourceId: string, itemIds: string[]) => void;
}

export interface FeedRefreshResult {
  error: string | null;
  inserted: number;
  sourceId: string;
}

export { FeedSubscriptionError };
export { FeedWebPageError } from './feedSubscribableFeed.js';

function iso(at: number) {
  return new Date(at).toISOString();
}

/** Exponential backoff after failures, honoring a longer Retry-After. */
export function nextFeedFetchAfterFailure(now: number, failureCount: number, retryAfterMs: number | null) {
  const backoff = Math.min(FEED_REFRESH_INTERVAL_MS * 2 ** Math.max(0, failureCount), FEED_MAX_BACKOFF_MS);
  return iso(now + Math.max(backoff, retryAfterMs ?? 0));
}

function normalizeInputUrl(value: string) {
  const trimmed = value.trim();
  if (!trimmed) throw new FeedSubscriptionError('Enter a feed or website address.');
  return /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

export interface AddFeedSubscriptionInput {
  groupName?: string | null;
  /** Home page an OPML file names for the feed. */
  siteUrl?: string | null;
  title?: string | null;
  url: string;
}

/**
 * Adds a subscription from a feed or website address: a web page is searched
 * for its feed. The first fetch keeps the newest posts only.
 */
export async function addFeedSubscription(deps: FeedFetcherDeps, input: AddFeedSubscriptionInput) {
  const inputUrl = normalizeInputUrl(input.url);
  const { existing, allowLocal } = await deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    return { allowLocal: readFeedAllowPrivateNetwork(sqlite), existing: findKnownFeedSubscription(sqlite, inputUrl) };
  });
  if (existing) return { created: false, inserted: 0, subscription: existing };
  // Like a stored subscription: only an address that is itself private reaches the local network.
  const allowPrivateNetwork = allowLocal && isPrivateNetworkFeedUrl(inputUrl);
  const { feedUrl, parsed: feed, response: okResponse } = await loadSubscribableFeed(deps, inputUrl, input.siteUrl ?? null, allowPrivateNetwork);
  return deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    const duplicate = findKnownFeedSubscription(sqlite, feedUrl);
    if (duplicate) {
      if (inputUrl !== feedUrl) rememberFeedAddress(sqlite, duplicate.id, inputUrl);
      return { created: false, inserted: 0, subscription: duplicate };
    }
    return storeNewFeedSubscription(deps, sqlite, { ...input, feed, feedUrl, inputUrl, response: okResponse });
  });
}

/** Stores a subscription just fetched for the first time, with its newest posts. */
export function storeNewFeedSubscription(deps: FeedFetcherDeps, sqlite: DatabaseMigrationTarget, input: Pick<AddFeedSubscriptionInput, 'groupName' | 'title'> & {
  feed: Extract<FeedResponseResult, { kind: 'feed' }>;
  feedUrl: string;
  inputUrl: string;
  response: FeedOkResponse;
}) {
  const { feed, feedUrl, inputUrl, response } = input;
  const now = (deps.now ?? Date.now)();
  const subscription = insertFeedSubscription(sqlite, {
    feedUrl,
    groupName: input.groupName ?? null,
    now: iso(now),
    siteUrl: feed.siteUrl,
    title: input.title?.trim() || feed.title || new URL(feedUrl).hostname
  });
  if (inputUrl !== feedUrl) rememberFeedAddress(sqlite, subscription.id, inputUrl);
  // A list page only carries titles and links: the article comes from each post's own page.
  if (webListRuleOf(feedUrl)) updateFeedSubscription(sqlite, subscription.id, { autoFullText: true }, iso(now));
  const inserted = ingestFeedItems(sqlite, {
    firstFetch: true, items: feed.items, now: iso(now), siteName: subscription.title, sourceId: subscription.id
  });
  recordFeedFetchOutcome(sqlite, subscription.id, {
    at: iso(now), error: null, etag: response.etag, lastModified: response.lastModified,
    nextFetchAt: iso(now + FEED_REFRESH_INTERVAL_MS)
  });
  if (inserted.length > 0) deps.onInserted?.(subscription.id, inserted);
  return { created: true, inserted: inserted.length, subscription: getFeedSubscription(sqlite, subscription.id)! };
}

/**
 * Keeps an address that could not be fetched as a subscription marked as
 * failing, so an imported list loses nothing; later refreshes retry it.
 */
export async function addUnfetchedFeedSubscription(deps: FeedFetcherDeps, input: AddFeedSubscriptionInput, message: string) {
  const feedUrl = normalizeInputUrl(input.url);
  const now = (deps.now ?? Date.now)();
  await deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    if (findKnownFeedSubscription(sqlite, feedUrl)) return;
    const subscription = insertFeedSubscription(sqlite, {
      feedUrl,
      groupName: input.groupName ?? null,
      now: iso(now),
      siteUrl: input.siteUrl ?? null,
      title: input.title?.trim() || feedUrl
    });
    recordFeedFetchOutcome(sqlite, subscription.id, { at: iso(now), error: message, nextFetchAt: nextFeedFetchAfterFailure(now, 0, null) });
  });
}

async function fetchSubscription(deps: FeedFetcherDeps, subscription: FeedSubscription, now: number) {
  const { allowPrivateNetwork, feedUrl } = subscription;
  const response = await requestFeed(deps.fetch, {
    allowPrivateNetwork,
    etag: subscription.etag,
    lastModified: subscription.lastModified,
    url: feedUrl
  }, now);
  const webList = webListRuleOf(feedUrl);
  if (response.kind === 'not-modified') return { kind: 'unchanged' as const };
  const neverFetched = subscription.lastSuccessAt === null;
  if (response.kind === 'http-error') {
    // One missing answer may pass; a feed that never worked or has long stopped is looked for again.
    const lost = !webList && (neverFetched || classifyFeedFailure(subscription, { everyFeedFailing: false, now }) === 'longTerm');
    const moved = lost
      ? await findMovedFeed(deps, { allowPrivateNetwork, feedUrl, siteUrl: subscription.siteUrl, status: response.status })
      : null;
    if (!moved || moved.parsed.kind === 'page') {
      return { kind: 'failed' as const, message: describeHttpStatus(response.status), retryAfterMs: response.retryAfterMs };
    }
    return { kind: 'fetched' as const, feed: moved.parsed, movedTo: moved.feedUrl, response: moved.response as FeedOkResponse };
  }
  const parsed = await deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl, webList });
  if (parsed.kind !== 'page') {
    const movedTo = response.movedTo && webList ? webListAddress(response.movedTo, webList) : response.movedTo ?? null;
    return { kind: 'fetched' as const, feed: parsed, movedTo, response };
  }
  // A website address kept from an import that failed: look for its feed once the site answers.
  if (neverFetched) {
    const found = await sniffFeed(deps, response.finalUrl, parsed.candidates, allowPrivateNetwork, parsed.anchors);
    if (found.parsed.kind !== 'page') {
      return { kind: 'fetched' as const, feed: found.parsed, movedTo: found.feedUrl, response: found.response as FeedOkResponse };
    }
  }
  return { kind: 'failed' as const, message: 'Feed address now returns a web page.', retryAfterMs: null };
}

type FetchedFeed = Extract<Awaited<ReturnType<typeof fetchSubscription>>, { kind: 'fetched' }>;

/**
 * A fetch that skipped past posts reads older pages until it meets a known
 * post again. Judged against the posts known before this fetch, so before
 * anything of it is stored.
 */
async function closeFeedGap(deps: FeedFetcherDeps, subscription: FeedSubscription, outcome: FetchedFeed, budget: FeedBackfillBudget) {
  const sourceId = subscription.id;
  const direct = outcome.feed.items;
  const found = await deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    return detectFeedGap(sqlite, sourceId, direct, FEED_FETCH_ITEM_LIMIT);
  });
  if (!found) return null;
  // Only too many new posts: keeping all of them closes it.
  if (found.reachesKnown) return { gap: found, items: direct, joined: true, recovered: 0 };
  const older = await pageBackForGap(deps, {
    allowPrivateNetwork: subscription.allowPrivateNetwork,
    budget,
    feedUrl: subscription.feedUrl,
    finalUrl: outcome.response.finalUrl,
    isKnown: (items) => deps.withDatabase((sqlite) => hasKnownFeedItem(sqlite, sourceId, items)),
    pagination: outcome.feed.pagination
  });
  const directKeys = new Set(direct.map((item) => item.dedupKey));
  const recovered = new Set(older.items.filter((item) => !directKeys.has(item.dedupKey)).map((item) => item.dedupKey)).size;
  return { gap: found, items: [...direct, ...older.items], joined: older.joined, recovered };
}

/** Fetches one subscription and stores any new posts. Failures are recorded, not thrown. */
export async function refreshFeedSubscription(
  deps: FeedFetcherDeps,
  sourceId: string,
  budget: FeedBackfillBudget = createFeedBackfillBudget()
): Promise<FeedRefreshResult> {
  const subscription = await deps.withDatabase((sqlite) => getFeedSubscription(sqlite, sourceId));
  if (!subscription) throw new FeedSubscriptionError('Subscription not found.');
  const now = (deps.now ?? Date.now)();
  let outcome: Awaited<ReturnType<typeof fetchSubscription>>;
  try {
    outcome = await fetchSubscription(deps, subscription, now);
  } catch (error) {
    const message = error instanceof FeedHttpError || error instanceof Error ? error.message : String(error);
    outcome = { kind: 'failed', message, retryAfterMs: null };
  }
  // A subscription that never stored a post starts like a new one: newest posts only, no gap to close.
  const firstFetch = subscription.lastSuccessAt === null
    && await deps.withDatabase((sqlite) => {
      ensureFeedSidecar(sqlite, deps.sidecarPath());
      return !hasSeenFeedItems(sqlite, sourceId);
    });
  // A list page has no older pages to read back through.
  const gap = outcome.kind === 'fetched' && !firstFetch && !webListRuleOf(subscription.feedUrl) ? await closeFeedGap(deps, subscription, outcome, budget) : null;
  const result = await deps.withDatabase((sqlite) => {
    if (outcome.kind === 'failed') {
      recordFeedFetchOutcome(sqlite, sourceId, {
        at: iso(now), error: outcome.message,
        nextFetchAt: nextFeedFetchAfterFailure(now, subscription.failureCount, outcome.retryAfterMs)
      });
      return { error: outcome.message, inserted: 0, sourceId };
    }
    const nextFetchAt = iso(now + FEED_REFRESH_INTERVAL_MS);
    if (outcome.kind === 'unchanged') {
      recordFeedFetchOutcome(sqlite, sourceId, { at: iso(now), error: null, nextFetchAt });
      return { error: null, inserted: 0, sourceId };
    }
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    // Across a gap every post read is kept, so none is set aside as seen and lost.
    const items = gap?.items ?? outcome.feed.items;
    const inserted = ingestFeedItems(sqlite, {
      firstFetch, items, ...(gap ? { limit: items.length } : {}), now: iso(now), siteName: subscription.title, sourceId
    });
    if (gap && !gap.joined) {
      recordFeedGap(sqlite, {
        gapFrom: gap.gap.gapFrom, gapTo: earliestFeedItemDate(items), now: iso(now), recoveredCount: gap.recovered, sourceId
      });
    }
    if (outcome.movedTo) moveFeedSubscription(sqlite, sourceId, outcome.movedTo, iso(now));
    recordFeedFetchOutcome(sqlite, sourceId, {
      at: iso(now), error: null, etag: outcome.response.etag, lastModified: outcome.response.lastModified,
      nextFetchAt, siteUrl: outcome.feed.siteUrl
    });
    if (inserted.length > 0) deps.onInserted?.(sourceId, inserted);
    return { error: null, inserted: inserted.length, sourceId };
  });
  if (deps.lookupIcons && !result.error) await refreshFeedIcon(deps, subscription).catch(() => undefined);
  return result;
}

/** Refreshes every subscription in turn, skipping ones still backing off from failures. */
export async function refreshAllFeedSubscriptions(deps: FeedFetcherDeps) {
  const now = (deps.now ?? Date.now)();
  const subscriptions = await deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite));
  return refreshFeedSubscriptions(deps, subscriptions
    .filter((subscription) => !isFeedSubscriptionBackingOff(subscription, now))
    .map((subscription) => subscription.id));
}

/** Refreshes the given subscriptions in turn; ones removed meanwhile are skipped. */
export async function refreshFeedSubscriptions(deps: FeedFetcherDeps, sourceIds: string[]) {
  const results: FeedRefreshResult[] = [];
  const budget = createFeedBackfillBudget();
  for (const sourceId of sourceIds) {
    try {
      results.push(await refreshFeedSubscription(deps, sourceId, budget));
    } catch (error) {
      if (!(error instanceof FeedSubscriptionError)) throw error;
    }
  }
  // Old read posts of what this computer fetches give up their bodies; other devices receive the shortened posts by sync.
  await compactFeedItemsInBatches(deps.withDatabase);
  return results;
}
