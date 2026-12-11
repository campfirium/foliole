import { describe, expect, it } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedSubscriptions';

import { feedGapDays, formatFeedInterval, formatFeedLastPost, formatFeedShortInterval, initialOpmlSelection, planOpmlImport, formatFeedShortAddress } from './feedManagementModel';
import { groupFeedSubscriptions } from './FeedSubscriptionColumn';

function subscription(id: string, groupName: string | null): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, localOnly: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null, failureCount: 0, feedUrl: `https://${id}.example/feed`,
    groupName, id, lastAttemptAt: null, lastError: null, lastModified: null, lastSuccessAt: null,
    nextFetchAt: null, refreshIntervalMinutes: null, siteUrl: null, title: id
  };
}

describe('feed subscription management model', () => {
  it('lists ungrouped subscriptions apart from named groups in name order', () => {
    const { groups, ungrouped } = groupFeedSubscriptions([
      subscription('a', 'Tech'), subscription('b', null), subscription('c', 'Art'), subscription('d', 'Tech')
    ]);
    expect(ungrouped.map((item) => item.id)).toEqual(['b']);
    expect(groups.map((group) => [group.name, group.subscriptions.map((item) => item.id)])).toEqual([['Art', ['c']], ['Tech', ['a', 'd']]]);
  });

  it('preselects only feeds not yet subscribed in an OPML preview', () => {
    const rows = planOpmlImport([
      { feedUrl: 'https://a.example/feed', groupName: null, siteUrl: null, title: 'A' },
      { feedUrl: 'https://new.example/feed', groupName: 'Tech', siteUrl: null, title: 'New' }
    ], [subscription('a', null)]);
    expect(rows.map((row) => row.existing)).toEqual([true, false]);
    expect([...initialOpmlSelection(rows)]).toEqual(['https://new.example/feed']);
  });

  it('names refresh intervals in the largest whole unit', () => {
    const t = (key: string, values?: Record<string, unknown>) => `${key}:${values?.count ?? ''}`;
    expect([0, 15, 120, 1440].map((minutes) => formatFeedInterval(t as never, minutes))).toEqual([
      'desktop.feed.interval.off:', 'desktop.feed.interval.minutes:15', 'desktop.feed.interval.hours:2', 'desktop.feed.interval.days:1'
    ]);
  });

  it('formats short locale-independent interval tags and compact last-post ages', () => {
    expect([0, 15, 120, 1440].map(formatFeedShortInterval)).toEqual(['Manual', '15m', '2h', '1d']);
    const now = Date.parse('2026-12-10T00:00:00.000Z');
    expect(formatFeedLastPost(null, 'en', now)).toBe('—');
    expect(formatFeedLastPost('2026-12-09T23:59:30.000Z', 'en', now)).toBe('<1m');
    expect(formatFeedLastPost('2026-12-09T12:00:00.000Z', 'en', now)).toBe('12h');
    expect(formatFeedLastPost('2026-12-05T00:00:00.000Z', 'en', now)).toBe('5d');
    expect(formatFeedLastPost('2026-05-01T00:00:00.000Z', 'en', now)).toBe('7M');
    expect(formatFeedLastPost('2025-12-15T00:00:00.000Z', 'en', now)).toBe('11M');
    expect(formatFeedLastPost('2021-05-01T00:00:00.000Z', 'en', now)).toBe('5y');
  });

  it('spans a gap in whole days only when both of its ends are dated', () => {
    const gap = { detectedAt: '2026-12-08T00:00:00.000Z', id: 'g', recentCount: 1, recoveredCount: 0 };
    expect(feedGapDays({ ...gap, gapFrom: '2026-12-01T00:00:00.000Z', gapTo: '2026-12-04T10:00:00.000Z' })).toBe(3);
    expect(feedGapDays({ ...gap, gapFrom: '2026-12-01T00:00:00.000Z', gapTo: '2026-12-01T02:00:00.000Z' })).toBe(1);
    expect(feedGapDays({ ...gap, gapFrom: null, gapTo: '2026-12-04T00:00:00.000Z' })).toBeNull();
  });
});

it('shortens a feed address to its main domain and marks a hidden path', () => {
  expect([
    'https://www.solidot.org/index.rss',
    'https://feed.iplaysoft.com/',
    'http://feeds2.feedburner.com/programthink',
    'https://blog.example.com.cn/atom.xml',
    'https://someone.github.io/feed.xml',
    'http://127.0.0.1:8080/feed'
  ].map(formatFeedShortAddress)).toEqual(['solidot.org/…', 'iplaysoft.com', 'feedburner.com/…', 'example.com.cn/…', 'someone.github.io/…', '127.0.0.1/…']);
});
