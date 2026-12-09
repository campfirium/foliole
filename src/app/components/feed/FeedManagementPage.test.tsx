import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const repository = vi.hoisted(() => ({
  listRemoteSources: vi.fn(async () => [{ fetcherDeviceName: 'Studio Mac', fetcherGone: false, groupName: null, handoffRequested: false, id: 'r1', title: 'Remote feed' }]),
  listSubscriptions: vi.fn(),
  loadBufferSettings: vi.fn(async () => ({ backlog: false, cloudFailingSourceIds: [], enabled: false, hasToken: false, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: '' })),
  loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })),
  countItems: vi.fn(async () => ({ a: 14 })),
  refreshSources: vi.fn(async () => [{ error: null, inserted: 0, sourceId: 'a' }]),
  updateSubscription: vi.fn(async () => null)
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));

const { FeedManagementPage } = await import('./FeedManagementPage');

function subscription(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://a.example/feed', gap: null, groupName: null, id: 'a', lastAttemptAt: '2026-12-08T11:00:00.000Z',
    lastError: null, lastModified: null, lastSuccessAt: '2026-12-08T11:00:00.000Z', localOnly: false, nextFetchAt: null,
    refreshIntervalMinutes: null, siteUrl: null, title: 'Alpha', ...patch
  } as FeedSubscription;
}

beforeEach(() => {
  vi.clearAllMocks();
  repository.listSubscriptions.mockResolvedValue([
    subscription({}),
    subscription({ failureCount: 2, feedUrl: 'http://127.0.0.1:1/feed.xml', id: 'b', lastError: 'net::ERR_CONNECTION_REFUSED', title: 'Probe' })
  ]);
});

it('lists every subscription as a table row with post count, only a set interval and the status', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(document.querySelector('[data-feed-subscription-row="b"] [data-feed-status="failing"]')?.getAttribute('title')).toMatch(/ERR_CONNECTION_REFUSED/);
  expect(document.querySelector('[data-feed-subscription-row="b"] [data-feed-failure]')?.getAttribute('data-feed-failure')).toBe('temporary');
  await waitFor(() => expect(document.querySelector('[data-feed-subscription="a"]')?.textContent).toContain('14'));
  expect(document.querySelector('[data-feed-subscription="a"] [data-feed-interval]')?.getAttribute('data-feed-interval')).toBe('default');
  fireEvent.click(screen.getAllByTestId('feed-auto-full-text')[0]!);
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('a', { autoFullText: true }));
});

it('searches by name and filters to the subscriptions with problems', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ groupName: 'Tech' }),
    subscription({ failureCount: 8, id: 'b', lastAttemptAt: '2026-12-08T11:00:00.000Z', lastError: 'net::ERR_CONNECTION_REFUSED', lastSuccessAt: '2026-11-01T00:00:00.000Z', title: 'Probe' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'Open title search' }));
  const searchBox = screen.getByRole('search').querySelector('input')!;
  fireEvent.change(searchBox, { target: { value: 'tech' } });
  expect(screen.queryByText('Probe')).toBeNull();
  fireEvent.change(searchBox, { target: { value: '' } });
  fireEvent.click(await screen.findByTestId('feed-filter-failing'));
  expect(screen.queryByText('Alpha')).toBeNull();
  expect(screen.getByText('Probe')).toBeTruthy();
});

it('groups subscriptions under collapsible folders with the ungrouped ones after', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ groupName: 'Tech', id: 'g1', title: 'In Tech' }),
    subscription({ id: 'u1', title: 'Loose' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('In Tech');
  expect(screen.getByText('Loose')).toBeTruthy();
  fireEvent.click(document.querySelector('[data-feed-group="Tech"]')!);
  expect(screen.queryByText('In Tech')).toBeNull();
  expect(screen.getByText('Loose')).toBeTruthy();
});

it('opens the row menu on right-click and refreshes that subscription', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.contextMenu(document.querySelector('[data-feed-subscription-row="a"]')!);
  fireEvent.click(await screen.findByText('Refresh now'));
  await waitFor(() => expect(repository.refreshSources).toHaveBeenCalledWith(['a']));
});

it('goes back with the header button', async () => {
  const onClose = vi.fn();
  renderWithLocalization(<FeedManagementPage onClose={onClose} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
  expect(onClose).toHaveBeenCalled();
});

it('opens Feed with the management page and drops it when Feed closes', async () => {
  const store = await import('./feedViewStore');
  store.openFeedManagement();
  expect(store.isFeedViewOpen()).toBe(true);
  const { renderHook } = await import('@testing-library/react');
  expect(renderHook(() => store.useFeedManaging()).result.current).toBe(true);
  store.closeFeedView();
  expect(renderHook(() => store.useFeedManaging()).result.current).toBe(false);
});

it('holds OPML import and export and the subscriptions other computers fetch', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(screen.getByRole('button', { name: /Import OPML/ })).toBeTruthy();
  expect(screen.getByRole('button', { name: /Export OPML/ })).toBeTruthy();
  expect(await screen.findByText('Remote feed')).toBeTruthy();
});

it('flags a subscription that has failed for days as long term, with the reason', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ failureCount: 8, id: 'dead', lastError: 'HTTP 404', lastSuccessAt: '2026-11-01T00:00:00.000Z', title: 'Dead' }),
    subscription({ id: 'ok', title: 'Fine' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Dead');
  const status = document.querySelector('[data-feed-subscription-row="dead"] [data-feed-failure]');
  expect(status?.getAttribute('data-feed-failure')).toBe('longTerm');
  expect(status?.textContent).toMatch(/address may be dead/);
  expect(status?.getAttribute('title')).toMatch(/Reason: HTTP 404/);
});
