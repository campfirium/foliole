import { describe, expect, it } from 'vitest';

import {
  DEFAULT_FEED_FETCH_SETTINGS,
  dueFeedSubscriptions,
  nextFeedFetchDueAt,
  nextFeedWakeAt,
  normalizeFeedFetchSettings
} from './feedSchedule.js';
import type { FeedSubscription } from './feedSubscriptions.js';

const NOW = Date.parse('2026-12-08T12:00:00.000Z');
const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

function subscription(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, localOnly: false, createdAt: minutesAgo(1000), etag: null, failureCount: 0, feedUrl: 'https://x.example/feed',
    groupName: null, id: 'src', lastAttemptAt: null, lastError: null, lastModified: null, lastSuccessAt: null,
    nextFetchAt: null, refreshIntervalMinutes: null, siteUrl: null, title: 'X', ...patch
  };
}

describe('feed fetch settings', () => {
  it('defaults to fetching on launch and every 30 minutes, ignoring invalid values', () => {
    expect(normalizeFeedFetchSettings(undefined)).toEqual({ allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: true, retentionMonths: 12 });
    expect(normalizeFeedFetchSettings({ intervalMinutes: -5, refreshOnLaunch: 'yes' })).toEqual(DEFAULT_FEED_FETCH_SETTINGS);
    expect(normalizeFeedFetchSettings({ intervalMinutes: 0, refreshOnLaunch: false })).toEqual({ allowPrivateNetwork: false, enabled: true, intervalMinutes: 0, refreshOnLaunch: false, retentionMonths: 12 });
    expect(normalizeFeedFetchSettings({ retentionMonths: 0 }).retentionMonths).toBe(0);
    expect(normalizeFeedFetchSettings({ retentionMonths: -1 }).retentionMonths).toBe(12);
    expect(normalizeFeedFetchSettings({ retentionMonths: 1.5 }).retentionMonths).toBe(12);
    expect(normalizeFeedFetchSettings({ allowPrivateNetwork: 'yes' }).allowPrivateNetwork).toBe(false);
    expect(normalizeFeedFetchSettings({ enabled: false }).enabled).toBe(false);
    expect(normalizeFeedFetchSettings({ enabled: 'no' }).enabled).toBe(true);
    expect(normalizeFeedFetchSettings({ allowPrivateNetwork: true }).allowPrivateNetwork).toBe(true);
  });
});

describe('when subscriptions are due', () => {
  const settings = { allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: true, retentionMonths: 12 };

  it('uses the default interval from the last attempt, and a source interval when set', () => {
    const fresh = subscription({ id: 'fresh', lastAttemptAt: minutesAgo(10) });
    const stale = subscription({ id: 'stale', lastAttemptAt: minutesAgo(31) });
    const hourly = subscription({ id: 'hourly', lastAttemptAt: minutesAgo(31), refreshIntervalMinutes: 60 });
    const never = subscription({ id: 'never' });
    expect(dueFeedSubscriptions([fresh, stale, hourly, never], settings, NOW).map((item) => item.id)).toEqual(['stale', 'never']);
    expect(nextFeedWakeAt([fresh, hourly], settings)).toBe(NOW + 20 * 60_000);
  });

  it('never refreshes a source switched off, or anything when the default is off', () => {
    const off = subscription({ id: 'off', lastAttemptAt: minutesAgo(999), refreshIntervalMinutes: 0 });
    const inherits = subscription({ id: 'inherits', lastAttemptAt: minutesAgo(999) });
    const own = subscription({ id: 'own', lastAttemptAt: minutesAgo(999), refreshIntervalMinutes: 15 });
    expect(nextFeedFetchDueAt(off, settings)).toBeNull();
    const allOff = { allowPrivateNetwork: false, enabled: true, intervalMinutes: 0, refreshOnLaunch: true, retentionMonths: 12 };
    expect(dueFeedSubscriptions([off, inherits, own], allOff, NOW).map((item) => item.id)).toEqual(['own']);
    expect(nextFeedWakeAt([off, inherits], allOff)).toBeNull();
  });

  it('waits out the backoff of a failing source even when its interval has passed', () => {
    const failing = subscription({ failureCount: 2, lastAttemptAt: minutesAgo(45), nextFetchAt: new Date(NOW + 60 * 60_000).toISOString() });
    expect(dueFeedSubscriptions([failing], settings, NOW)).toEqual([]);
    expect(nextFeedFetchDueAt(failing, settings)).toBe(NOW + 60 * 60_000);
  });
});
