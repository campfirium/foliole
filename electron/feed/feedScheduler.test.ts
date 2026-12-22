// @vitest-environment node
import { describe, expect, it } from 'vitest';

import type { FeedFetchSettings } from '../../lib/core/feed/feedSchedule.js';
import type { FeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';

import { createFeedScheduler, FEED_LAUNCH_DELAY_MS } from './feedScheduler.js';

function subscription(id: string, patch: Partial<FeedSubscription> = {}): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, localOnly: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null, failureCount: 0, feedUrl: `https://${id}.example/feed`,
    groupName: null, id, lastAttemptAt: null, lastError: null, lastModified: null, lastSuccessAt: null,
    nextFetchAt: null, refreshIntervalMinutes: null, siteUrl: null, title: id, ...patch
  };
}

/** A manual clock: timers fire only when the test advances time. */
function harness(settings: FeedFetchSettings, initial: FeedSubscription[], loadSettings = async () => settings) {
  let now = Date.parse('2026-12-08T00:00:00.000Z');
  let timers: { at: number; id: number; run: () => void }[] = [];
  let nextId = 1;
  let subscriptions = initial;
  const refreshed: string[][] = [];
  const scheduler = createFeedScheduler({
    clock: {
      clearTimeout: (handle) => { timers = timers.filter((timer) => timer.id !== handle); },
      now: () => now,
      setTimeout: (run, delayMs) => {
        const id = nextId++;
        timers.push({ at: now + delayMs, id, run });
        return id;
      }
    },
    listSubscriptions: async () => subscriptions,
    loadSettings,
    refresh: async (ids) => {
      refreshed.push(ids);
      const at = new Date(now).toISOString();
      subscriptions = subscriptions.map((item) => ids.includes(item.id) ? { ...item, lastAttemptAt: at, lastSuccessAt: at } : item);
    }
  });
  const flush = async () => {
    for (let index = 0; index < 10; index += 1) await Promise.resolve();
  };
  return {
    advance: async (ms: number) => {
      const until = now + ms;
      for (;;) {
        const due = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((timer) => timer !== due);
        now = due.at;
        due.run();
        await flush();
      }
      now = until;
    },
    flush,
    pending: () => timers.length,
    refreshed,
    scheduler
  };
}

describe('feed scheduler', () => {
  it('fetches every source shortly after launch, then each on its interval', async () => {
    const run = harness({ allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: true, retentionMonths: 12 }, [subscription('a'), subscription('b', { refreshIntervalMinutes: 60 })]);
    run.scheduler.start();
    await run.flush();
    await run.advance(FEED_LAUNCH_DELAY_MS - 1);
    expect(run.refreshed).toEqual([]);
    await run.advance(1);
    expect(run.refreshed).toEqual([['a', 'b']]);
    await run.advance(30 * 60_000);
    expect(run.refreshed).toEqual([['a', 'b'], ['a']]);
    await run.advance(30 * 60_000);
    expect(run.refreshed).toEqual([['a', 'b'], ['a'], ['a', 'b']]);
    run.scheduler.stop();
    expect(run.pending()).toBe(0);
  });

  it('skips the launch fetch when it is off and fetches nothing while automatic refresh is off', async () => {
    const fetched = subscription('a', { lastAttemptAt: '2026-12-07T23:50:00.000Z' });
    const run = harness({ allowPrivateNetwork: false, enabled: true, intervalMinutes: 0, refreshOnLaunch: false, retentionMonths: 12 }, [fetched]);
    run.scheduler.start();
    await run.flush();
    await run.advance(24 * 60 * 60_000);
    expect(run.refreshed).toEqual([]);
    run.scheduler.stop();
  });

  it('leaves sources that are backing off out of the launch fetch', async () => {
    const failing = subscription('down', { failureCount: 3, nextFetchAt: '2026-12-08T06:00:00.000Z' });
    const run = harness({ allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: true, retentionMonths: 12 }, [subscription('up'), failing]);
    run.scheduler.start();
    await run.flush();
    await run.advance(FEED_LAUNCH_DELAY_MS);
    expect(run.refreshed).toEqual([['up']]);
    run.scheduler.stop();
  });

  it('keeps a wake armed when the first read of the settings fails', async () => {
    const settings: FeedFetchSettings = { allowPrivateNetwork: false, enabled: true, intervalMinutes: 30, refreshOnLaunch: false, retentionMonths: 12 };
    let failures = 1;
    const run = harness(settings, [subscription('a')], async () => {
      if (failures-- > 0) throw new Error('library is busy');
      return settings;
    });
    run.scheduler.start();
    await run.flush();
    expect(run.pending()).toBe(1);
    await run.advance(10 * 60_000);
    expect(run.refreshed).toEqual([['a']]);
    run.scheduler.stop();
  });
});
