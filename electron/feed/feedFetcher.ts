import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { isPrivateNetworkFeedUrl } from '../../lib/core/feed/cloudFetchingRules.js';
import { detectFeedGap, earliestFeedItemDate, hasKnownFeedItem, recordFeedGap } from '../../lib/core/feed/feedGaps.js';
import { isFeedSubscriptionBackingOff } from '../../lib/core/feed/feedSchedule.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  FEED_FETCH_ITEM_LIMIT,
  findFeedSubscriptionByUrl,
  getFeedSubscription,
  ingestFeedItems,
  insertFeedSubscription,
  listFeedSubscriptions,
  readFeedAllowPrivateNetwork,
  recordFeedFetchOutcome,
  type FeedSubscription
} from '../../lib/core/feed/feedStore.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import { createFeedBackfillBudget, pageBackForGap, type FeedBackfillBudget } from './feedGapBackfill.js';
import { FeedHttpError, requestFeed, type FeedFetch, type FeedHttpResult } from './feedHttp.js';
import { refreshFeedIcon } from './feedIconFetch.js';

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

export class FeedSubscriptionError extends Error {}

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

function describeHttpFailure(result: Extract<FeedHttpResult, { kind: 'http-error' }>) {
  return `Feed server answered HTTP ${result.status}.`;
}

async function loadFeed(deps: FeedFetcherDeps, url: string, allowPrivateNetwork: boolean) {
  const response = await requestFeed(deps.fetch, { allowPrivateNetwork, url });
  if (response.kind !== 'ok') {
    throw new FeedSubscriptionError(response.kind === 'http-error' ? describeHttpFailure(response) : 'Feed returned no content.');
  }
  const parsed = await deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
  return { parsed, response };
}

/** Where sites commonly publish a feed when the home page declares none. */
const FEED_FALLBACK_PATHS = ['/feed', '/rss', '/feed.xml', '/rss.xml', '/atom.xml', '/index.xml'];

type LoadedFeed = Awaited<ReturnType<typeof loadFeed>>;

/**
 * Finds the feed behind a web page: its declared feeds first, then the usual
 * feed paths on the same site. The first address that is a feed wins.
 */
async function sniffFeed(deps: FeedFetcherDeps, pageUrl: string, candidates: string[], allowPrivateNetwork: boolean) {
  const origin = new URL(pageUrl).origin;
  const tried = new Set([pageUrl]);
  const queue = [...candidates, ...FEED_FALLBACK_PATHS.map((path) => `${origin}${path}`)];
  for (const candidate of queue) {
    if (tried.has(candidate)) continue;
    tried.add(candidate);
    let loaded: LoadedFeed;
    try {
      loaded = await loadFeed(deps, candidate, allowPrivateNetwork);
    } catch {
      continue;
    }
    if (loaded.parsed.kind !== 'page') return { feedUrl: candidate, ...loaded };
  }
  throw new FeedSubscriptionError('No feed was found at this address.');
}

export interface AddFeedSubscriptionInput {
  groupName?: string | null;
  title?: string | null;
  url: string;
}

/**
 * Adds a subscription from a feed or website address: a web page is searched
 * for its feed. The first fetch keeps the newest posts only.
 */
export async function addFeedSubscription(deps: FeedFetcherDeps, input: AddFeedSubscriptionInput) {
  let feedUrl = normalizeInputUrl(input.url);
  const { existing, allowLocal } = await deps.withDatabase((sqlite) => ({
    allowLocal: readFeedAllowPrivateNetwork(sqlite),
    existing: findFeedSubscriptionByUrl(sqlite, feedUrl)
  }));
  if (existing) return { created: false, inserted: 0, subscription: existing };
  // Like a stored subscription: only an address that is itself private reaches the local network.
  const allowPrivateNetwork = allowLocal && isPrivateNetworkFeedUrl(feedUrl);
  let { parsed, response } = await loadFeed(deps, feedUrl, allowPrivateNetwork);
  if (parsed.kind === 'page') {
    ({ feedUrl, parsed, response } = await sniffFeed(deps, response.finalUrl, parsed.candidates, allowPrivateNetwork));
    if (parsed.kind === 'page') throw new FeedSubscriptionError('No feed was found at this address.');
  }
  const feed = parsed;
  const okResponse = response as Extract<FeedHttpResult, { kind: 'ok' }>;
  const now = (deps.now ?? Date.now)();
  return deps.withDatabase((sqlite) => {
    const duplicate = findFeedSubscriptionByUrl(sqlite, feedUrl);
    if (duplicate) return { created: false, inserted: 0, subscription: duplicate };
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    const subscription = insertFeedSubscription(sqlite, {
      feedUrl,
      groupName: input.groupName ?? null,
      now: iso(now),
      siteUrl: feed.siteUrl,
      title: input.title?.trim() || feed.title || new URL(feedUrl).hostname
    });
    const inserted = ingestFeedItems(sqlite, {
      firstFetch: true, items: feed.items, now: iso(now), siteName: subscription.title, sourceId: subscription.id
    });
    recordFeedFetchOutcome(sqlite, subscription.id, {
      at: iso(now), error: null, etag: okResponse.etag, lastModified: okResponse.lastModified,
      nextFetchAt: iso(now + FEED_REFRESH_INTERVAL_MS)
    });
    if (inserted.length > 0) deps.onInserted?.(subscription.id, inserted);
    return { created: true, inserted: inserted.length, subscription: getFeedSubscription(sqlite, subscription.id)! };
  });
}

async function fetchSubscription(deps: FeedFetcherDeps, subscription: FeedSubscription, now: number) {
  const response = await requestFeed(deps.fetch, {
    allowPrivateNetwork: subscription.allowPrivateNetwork,
    etag: subscription.etag,
    lastModified: subscription.lastModified,
    url: subscription.feedUrl
  }, now);
  if (response.kind === 'not-modified') return { kind: 'unchanged' as const };
  if (response.kind === 'http-error') return { kind: 'failed' as const, message: describeHttpFailure(response), retryAfterMs: response.retryAfterMs };
  const parsed = await deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
  if (parsed.kind === 'page') return { kind: 'failed' as const, message: 'Feed address now returns a web page.', retryAfterMs: null };
  return { kind: 'fetched' as const, feed: parsed, response };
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
  const gap = outcome.kind === 'fetched' ? await closeFeedGap(deps, subscription, outcome, budget) : null;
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
      firstFetch: false, items, ...(gap ? { limit: items.length } : {}), now: iso(now), siteName: subscription.title, sourceId
    });
    if (gap && !gap.joined) {
      recordFeedGap(sqlite, {
        gapFrom: gap.gap.gapFrom, gapTo: earliestFeedItemDate(items), now: iso(now), recoveredCount: gap.recovered, sourceId
      });
    }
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
  return results;
}
