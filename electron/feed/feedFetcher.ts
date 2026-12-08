import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import {
  findFeedSubscriptionByUrl,
  getFeedSubscription,
  ingestFeedItems,
  insertFeedSubscription,
  listFeedSubscriptions,
  recordFeedFetchOutcome,
  type FeedSubscription
} from '../../lib/core/feed/feedStore.js';
import type { FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import { FeedHttpError, requestFeed, type FeedFetch, type FeedHttpResult } from './feedHttp.js';

export const FEED_REFRESH_INTERVAL_MS = 30 * 60 * 1000;
const FEED_MAX_BACKOFF_MS = 24 * 60 * 60 * 1000;

export interface FeedFetcherDeps {
  fetch: FeedFetch;
  now?: () => number;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
  /** Runs a short database step while holding the library connection. */
  withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>;
  sidecarPath: () => string;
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

/**
 * Adds a subscription from a feed or website address: a web page is searched
 * for its declared feed. The first fetch keeps the newest posts only.
 */
export async function addFeedSubscription(deps: FeedFetcherDeps, input: { allowPrivateNetwork?: boolean; url: string }) {
  const allowPrivateNetwork = input.allowPrivateNetwork === true;
  let feedUrl = normalizeInputUrl(input.url);
  const existing = await deps.withDatabase((sqlite) => findFeedSubscriptionByUrl(sqlite, feedUrl));
  if (existing) return { inserted: 0, subscription: existing };
  let { parsed, response } = await loadFeed(deps, feedUrl, allowPrivateNetwork);
  if (parsed.kind === 'page') {
    const candidate = parsed.candidates[0];
    if (!candidate) throw new FeedSubscriptionError('No feed was found at this address.');
    feedUrl = candidate;
    ({ parsed, response } = await loadFeed(deps, feedUrl, allowPrivateNetwork));
    if (parsed.kind === 'page') throw new FeedSubscriptionError('The declared feed is a web page, not a feed.');
  }
  const feed = parsed;
  const okResponse = response as Extract<FeedHttpResult, { kind: 'ok' }>;
  const now = (deps.now ?? Date.now)();
  return deps.withDatabase((sqlite) => {
    const duplicate = findFeedSubscriptionByUrl(sqlite, feedUrl);
    if (duplicate) return { inserted: 0, subscription: duplicate };
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    const subscription = insertFeedSubscription(sqlite, {
      allowPrivateNetwork,
      feedUrl,
      now: iso(now),
      siteUrl: feed.siteUrl,
      title: feed.title || new URL(feedUrl).hostname
    });
    const inserted = ingestFeedItems(sqlite, {
      firstFetch: true, items: feed.items, now: iso(now), siteName: subscription.title, sourceId: subscription.id
    });
    recordFeedFetchOutcome(sqlite, subscription.id, {
      at: iso(now), error: null, etag: okResponse.etag, lastModified: okResponse.lastModified,
      nextFetchAt: iso(now + FEED_REFRESH_INTERVAL_MS)
    });
    return { inserted: inserted.length, subscription: getFeedSubscription(sqlite, subscription.id)! };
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

/** Fetches one subscription and stores any new posts. Failures are recorded, not thrown. */
export async function refreshFeedSubscription(deps: FeedFetcherDeps, sourceId: string): Promise<FeedRefreshResult> {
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
  return deps.withDatabase((sqlite) => {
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
    const inserted = ingestFeedItems(sqlite, {
      firstFetch: false, items: outcome.feed.items, now: iso(now), siteName: subscription.title, sourceId
    });
    recordFeedFetchOutcome(sqlite, sourceId, {
      at: iso(now), error: null, etag: outcome.response.etag, lastModified: outcome.response.lastModified,
      nextFetchAt, siteUrl: outcome.feed.siteUrl
    });
    return { error: null, inserted: inserted.length, sourceId };
  });
}

/** Refreshes every subscription in turn, skipping ones still backing off from failures. */
export async function refreshAllFeedSubscriptions(deps: FeedFetcherDeps) {
  const now = (deps.now ?? Date.now)();
  const subscriptions = await deps.withDatabase((sqlite) => listFeedSubscriptions(sqlite));
  const results: FeedRefreshResult[] = [];
  for (const subscription of subscriptions) {
    const backingOff = subscription.failureCount > 0 && subscription.nextFetchAt !== null &&
      Date.parse(subscription.nextFetchAt) > now;
    if (backingOff) continue;
    results.push(await refreshFeedSubscription(deps, subscription.id));
  }
  return results;
}
