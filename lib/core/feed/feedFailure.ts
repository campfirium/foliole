import type { FeedSubscription } from './feedSubscriptions.js';

/** Failures that say this computer's own network is down, not that the feed is gone. */
const LOCAL_NETWORK_ERROR = /ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_IO_SUSPENDED|ERR_PROXY_CONNECTION_FAILED|ENOTFOUND|EAI_AGAIN|ENETUNREACH/i;

/** Failing this many times in a row, with no success for the days below, is no longer a hiccup. */
export const FEED_LONG_TERM_FAILURE_COUNT = 6;
export const FEED_LONG_TERM_FAILURE_DAYS = 3;
/** With fewer subscriptions than this, "everything fails" says nothing about the network. */
const FEED_ALL_FAILING_MIN_SUBSCRIPTIONS = 3;

export type FeedFailureKind = 'temporary' | 'longTerm';

/** True when every subscription is failing at once, which points at this computer's network and not at the feeds. */
export function isEveryFeedFailing(subscriptions: readonly FeedSubscription[]) {
  return subscriptions.length >= FEED_ALL_FAILING_MIN_SUBSCRIPTIONS && subscriptions.every((subscription) => subscription.lastError !== null);
}

/**
 * Tells a hiccup (offline, site briefly down, rate limit) from a feed that has
 * stopped working: null without an error; "long term" only after repeated
 * failures with no success for days, and never while this computer's network
 * is the likely cause.
 */
export function classifyFeedFailure(
  subscription: FeedSubscription,
  context: { everyFeedFailing: boolean; now: number }
): FeedFailureKind | null {
  if (subscription.lastError === null) return null;
  if (context.everyFeedFailing || LOCAL_NETWORK_ERROR.test(subscription.lastError)) return 'temporary';
  const since = Date.parse(subscription.lastSuccessAt ?? subscription.createdAt);
  const days = Number.isNaN(since) ? 0 : (context.now - since) / 86_400_000;
  return subscription.failureCount >= FEED_LONG_TERM_FAILURE_COUNT && days >= FEED_LONG_TERM_FAILURE_DAYS ? 'longTerm' : 'temporary';
}
