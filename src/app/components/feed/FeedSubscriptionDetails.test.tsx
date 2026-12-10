import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const repository = vi.hoisted(() => ({
  countItems: vi.fn(async () => ({})),
  listRemoteSources: vi.fn(async () => []),
  listSubscriptions: vi.fn(),
  loadBufferSettings: vi.fn(),
  loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })),
  refreshSources: vi.fn(async () => [{ error: null, inserted: 0, sourceId: 'a' }]),
  updateSubscription: vi.fn(async () => null)
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));

const { FeedManagementPage } = await import('./FeedManagementPage');

function subscription(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://a.example/feed', gap: null, groupName: 'Tech', id: 'a', lastAttemptAt: '2026-12-08T11:00:00.000Z',
    lastError: null, lastModified: null, lastSuccessAt: '2026-12-08T11:00:00.000Z', localOnly: false, nextFetchAt: null,
    refreshIntervalMinutes: null, siteUrl: null, title: 'Alpha', ...patch
  } as FeedSubscription;
}

function buffer(enabled: boolean) {
  return { backlog: false, cloudFailingSourceIds: [], enabled, hasToken: enabled, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: '' };
}

const row = (id: string) => document.querySelector(`[data-feed-subscription="${id}"]`) as HTMLElement;
const details = (id: string) => document.querySelector(`[data-feed-subscription-details="${id}"]`);

beforeEach(() => {
  vi.clearAllMocks();
  repository.loadBufferSettings.mockResolvedValue(buffer(false));
  repository.listSubscriptions.mockResolvedValue([subscription({}), subscription({ feedUrl: 'https://b.example/feed', groupName: null, id: 'b', title: 'Beta' })]);
});

it('opens one row at a time in place with the address and how fetching goes', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(details('a')).toBeNull();
  fireEvent.click(row('a'));
  expect(details('a')?.textContent).toContain('https://a.example/feed');
  expect(details('a')?.querySelector('[data-feed-status="ok"]')?.textContent).toMatch(/Fetching fine · last fetched/);
  fireEvent.click(row('b'));
  expect(details('a')).toBeNull();
  expect(details('b')).not.toBeNull();
  fireEvent.click(row('b'));
  expect(details('b')).toBeNull();
});

it('names a real fetch failure with its reason in the opened row', async () => {
  repository.listSubscriptions.mockResolvedValue([subscription({ failureCount: 1, lastError: 'HTTP 503' })]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(row('a'));
  expect(details('a')?.querySelector('[data-feed-status="failing"]')?.textContent).toMatch(/Reason: HTTP 503.*last success/);
});

it('saves the edited name, group, interval and full text, then closes the row', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(row('a'));
  const save = screen.getByTestId('feed-details-save') as HTMLButtonElement;
  expect(save.disabled).toBe(true);
  fireEvent.change(screen.getByDisplayValue('Alpha'), { target: { value: 'Alpha news' } });
  fireEvent.click(screen.getByTestId('feed-edit-auto-full-text'));
  expect(save.disabled).toBe(false);
  fireEvent.click(save);
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('a', {
    autoFullText: true, groupName: 'Tech', localOnly: false, refreshIntervalMinutes: null, title: 'Alpha news'
  }));
  await waitFor(() => expect(details('a')).toBeNull());
});

it('refreshes the opened subscription from its panel', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(row('a'));
  fireEvent.click(screen.getByRole('button', { name: 'Refresh now' }));
  await waitFor(() => expect(repository.refreshSources).toHaveBeenCalledWith(['a']));
});

it('hides the cloud switch while cloud fetching is off', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  await waitFor(() => expect(repository.loadBufferSettings).toHaveBeenCalled());
  fireEvent.click(row('a'));
  expect(screen.getByTestId('feed-edit-auto-full-text')).toBeTruthy();
  expect(screen.queryByTestId('feed-edit-allow-cloud')).toBeNull();
});

it('offers allowing cloud fetching while it is on, saved as the opposite of local only', async () => {
  repository.loadBufferSettings.mockResolvedValue(buffer(true));
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(row('a'));
  const allow = await screen.findByTestId('feed-edit-allow-cloud');
  expect(allow.getAttribute('aria-checked')).toBe('true');
  expect(screen.getByText('Turn off to fetch only on this computer')).toBeTruthy();
  fireEvent.click(allow);
  fireEvent.click(screen.getByTestId('feed-details-save'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('a', expect.objectContaining({ localOnly: true })));
});

it('shows the same conditional cloud switch in the edit dialog from the row menu', async () => {
  repository.loadBufferSettings.mockResolvedValue(buffer(true));
  repository.listSubscriptions.mockResolvedValue([subscription({ localOnly: true })]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.contextMenu(document.querySelector('[data-feed-subscription-row="a"]')!);
  fireEvent.click(await screen.findByText('Edit…'));
  const allow = await screen.findByTestId('feed-edit-allow-cloud');
  expect(allow.getAttribute('aria-checked')).toBe('false');
});
