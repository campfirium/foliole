import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({
  getFeedRepository: () => ({ countUnread: vi.fn(async () => ({})), loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })) })
}));

const { FeedSubscriptionColumn } = await import('./FeedSubscriptionColumn');

function sub(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-11-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://a.example/feed', groupName: null, id: 'a', lastAttemptAt: null, lastError: null, lastModified: null,
    lastSuccessAt: new Date().toISOString(), localOnly: false, nextFetchAt: null, refreshIntervalMinutes: null, siteUrl: null, title: 'Alpha', ...patch
  } as FeedSubscription;
}

it('marks only a long-failing feed in the tree and keeps a hiccup quiet', () => {
  const subscriptions = [
    sub({ failureCount: 2, id: 'hiccup', lastError: 'HTTP 503', title: 'Hiccup' }),
    sub({ failureCount: 8, id: 'dead', lastError: 'HTTP 404', lastSuccessAt: '2026-11-02T00:00:00.000Z', title: 'Dead' }),
    sub({ id: 'fine', title: 'Fine' })
  ];
  const model = { groupName: null, remoteSources: [], setGroupName: vi.fn(), setSourceId: vi.fn(), sourceId: null, subscriptions };
  renderWithLocalization(<FeedSubscriptionColumn collapsedGroups={new Set()} model={model as never} onToggleGroup={vi.fn()} />);
  expect(screen.getAllByLabelText(/long time|很久|长期/)).toHaveLength(1);
  expect(screen.queryByLabelText(/503/)).toBeNull();
});

it('opens every feed on its first unread post and leaves the open post for another feed', () => {
  const model = { groupName: null, openAllFeeds: vi.fn(), remoteSources: [], showScope: vi.fn(), sourceId: 'a', subscriptions: [sub({})] };
  renderWithLocalization(<FeedSubscriptionColumn collapsedGroups={new Set()} model={model as never} onToggleGroup={vi.fn()} />);
  fireEvent.click(screen.getByText(/All feeds|所有订阅/));
  expect(model.openAllFeeds).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByText('Alpha'));
  expect(model.showScope).toHaveBeenCalledWith({ sourceId: 'a' });
});
