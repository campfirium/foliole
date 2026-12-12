import type { FeedSubscription } from './feedSubscriptions.js';

/** Fetcher-local setting key (main library `settings`, local only). */
export const FEED_FETCH_SETTINGS_KEY = 'feed_fetch_settings';

export interface FeedFetchSettings {
  /** Master switch: off stops background fetching and hides the Feed entry points; data stays. */
  enabled: boolean;
  /** Fetch every subscription shortly after the app starts. */
  refreshOnLaunch: boolean;
  /** Default automatic refresh interval in minutes; 0 turns automatic refresh off. */
  intervalMinutes: number;
  /**
   * Subscriptions whose own address is on this computer or the local network may
   * be fetched. An internet feed still cannot redirect or link full text into it.
   */
  allowPrivateNetwork: boolean;
  /**
   * Months after reading before an old post's body is shortened to a preview; 0 keeps every body. Posts without a web
   * page and posts saved as Topics always keep theirs.
   */
  retentionMonths: number;
}

export const DEFAULT_FEED_FETCH_SETTINGS: FeedFetchSettings = {
  allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: true, retentionMonths: 12
};

/** Retention periods the settings offer, in months, shortest first; 0 (keep every body) comes last. */
export const FEED_RETENTION_MONTH_CHOICES = [3, 6, 12, 24, 0] as const;

function isRetentionMonths(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 120;
}

/** Intervals the settings offer, in minutes; 0 is off. */
export const FEED_REFRESH_INTERVAL_CHOICES = [0, 15, 30, 60, 120, 360, 720, 1440] as const;

function isInterval(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 7 * 24 * 60;
}

export function normalizeFeedFetchSettings(raw: unknown): FeedFetchSettings {
  const value = raw && typeof raw === 'object' ? raw as Record<string, unknown> : {};
  return {
    allowPrivateNetwork: value.allowPrivateNetwork === true,
    enabled: value.enabled !== false,
    intervalMinutes: isInterval(value.intervalMinutes) ? value.intervalMinutes : DEFAULT_FEED_FETCH_SETTINGS.intervalMinutes,
    refreshOnLaunch: typeof value.refreshOnLaunch === 'boolean' ? value.refreshOnLaunch : DEFAULT_FEED_FETCH_SETTINGS.refreshOnLaunch,
    retentionMonths: isRetentionMonths(value.retentionMonths) ? value.retentionMonths : DEFAULT_FEED_FETCH_SETTINGS.retentionMonths
  };
}

export function effectiveFeedIntervalMinutes(subscription: FeedSubscription, settings: FeedFetchSettings) {
  return subscription.refreshIntervalMinutes ?? settings.intervalMinutes;
}

function parseAt(value: string | null) {
  if (!value) return null;
  const at = Date.parse(value);
  return Number.isNaN(at) ? null : at;
}

/** A failing subscription waits out its backoff before any automatic retry. */
export function isFeedSubscriptionBackingOff(subscription: FeedSubscription, now: number) {
  const next = parseAt(subscription.nextFetchAt);
  return subscription.failureCount > 0 && next !== null && next > now;
}

/**
 * When a subscription is next due for an automatic fetch, or null when it
 * never refreshes on its own. The interval counts from the last attempt, so
 * changing it takes effect at once.
 */
export function nextFeedFetchDueAt(subscription: FeedSubscription, settings: FeedFetchSettings) {
  const interval = effectiveFeedIntervalMinutes(subscription, settings);
  if (interval === 0) return null;
  const lastAttempt = parseAt(subscription.lastAttemptAt);
  const byInterval = lastAttempt === null ? 0 : lastAttempt + interval * 60_000;
  if (subscription.failureCount === 0) return byInterval;
  return Math.max(byInterval, parseAt(subscription.nextFetchAt) ?? 0);
}

export function dueFeedSubscriptions(subscriptions: FeedSubscription[], settings: FeedFetchSettings, now: number) {
  return subscriptions.filter((subscription) => {
    const due = nextFeedFetchDueAt(subscription, settings);
    return due !== null && due <= now;
  });
}

/** The earliest time any subscription becomes due, or null when none refresh automatically. */
export function nextFeedWakeAt(subscriptions: FeedSubscription[], settings: FeedFetchSettings) {
  let earliest: number | null = null;
  for (const subscription of subscriptions) {
    const due = nextFeedFetchDueAt(subscription, settings);
    if (due !== null && (earliest === null || due < earliest)) earliest = due;
  }
  return earliest;
}
