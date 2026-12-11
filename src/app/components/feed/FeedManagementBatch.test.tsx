import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const repository = vi.hoisted(() => ({
  countItems: vi.fn(async () => ({})),
  listRemoteSources: vi.fn(async () => []),
  listSubscriptions: vi.fn(),
  loadCloudFetchingSettings: vi.fn(async () => ({ backlog: false, cloudFailingSourceIds: [], enabled: false, hasToken: false, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: '' })),
  loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })),
  refreshSources: vi.fn(async () => [{ error: null, inserted: 1, sourceId: 'a' }]),
  removeSubscription: vi.fn<(id: string) => Promise<undefined>>(async () => undefined),
  updateSubscription: vi.fn(async () => null)
}));
const prompts = vi.hoisted(() => ({
  requestAppConfirmation: vi.fn(async () => true),
  requestAppTextInput: vi.fn(async () => 'Reading')
}));

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));
vi.mock('../../../shared/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/ui')>()),
  requestAppConfirmation: prompts.requestAppConfirmation,
  requestAppTextInput: prompts.requestAppTextInput
}));

const { FeedManagementPage } = await import('./FeedManagementPage');

function subscription(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://a.example/feed', gap: null, groupName: 'Tech', id: 'a', lastAttemptAt: '2026-12-08T11:00:00.000Z',
    lastError: null, lastModified: null, lastSuccessAt: '2026-12-08T11:00:00.000Z', localOnly: false, nextFetchAt: null,
    refreshIntervalMinutes: null, siteUrl: null, title: 'Alpha', ...patch
  } as FeedSubscription;
}

const checkbox = (id: string) => document.querySelector(`[data-feed-select="${id}"]`) as HTMLInputElement;

beforeEach(() => {
  vi.clearAllMocks();
  prompts.requestAppConfirmation.mockResolvedValue(true);
  prompts.requestAppTextInput.mockResolvedValue('Reading');
  repository.removeSubscription.mockImplementation(async () => undefined);
  repository.listSubscriptions.mockResolvedValue([
    subscription({ groupName: 'Tech', id: 'a', title: 'Alpha' }),
    subscription({ groupName: 'Tech', id: 'b', title: 'Beta' }),
    subscription({ groupName: null, id: 'c', title: 'Gamma' })
  ]);
});

it('shows the batch bar only when at least one row is checked, without opening the edit dialog', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(screen.queryByTestId('feed-batch-bar')).toBeNull();
  fireEvent.click(checkbox('a'));
  expect(screen.getByTestId('feed-batch-count').textContent).toBe('1 selected');
  expect(screen.queryByTestId('feed-subscription-edit')).toBeNull();
  fireEvent.click(screen.getByTestId('feed-batch-clear'));
  expect(screen.queryByTestId('feed-batch-bar')).toBeNull();
});

it('selects a whole group from the group checkbox and all visible rows from the table header', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByTestId('feed-select-group-Tech'));
  expect(screen.getByTestId('feed-batch-count').textContent).toBe('2 selected');
  expect(checkbox('a').checked).toBe(true);
  expect(checkbox('b').checked).toBe(true);
  expect(checkbox('c').checked).toBe(false);
  fireEvent.click(screen.getByTestId('feed-select-all'));
  expect(screen.getByTestId('feed-batch-count').textContent).toBe('3 selected');
  fireEvent.click(screen.getByTestId('feed-select-all'));
  expect(screen.queryByTestId('feed-batch-bar')).toBeNull();
});

it('runs batch auto full text on/off, group move and refresh for every selected subscription', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByTestId('feed-select-group-Tech'));

  fireEvent.click(screen.getByTestId('feed-batch-fulltext-on'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('b', { autoFullText: true }));
  expect(repository.updateSubscription).toHaveBeenCalledWith('a', { autoFullText: true });

  fireEvent.click(screen.getByTestId('feed-batch-fulltext-off'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('b', { autoFullText: false }));

  fireEvent.click(screen.getByTestId('feed-batch-move'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('b', { groupName: 'Reading' }));
  expect(repository.updateSubscription).toHaveBeenCalledWith('a', { groupName: 'Reading' });

  fireEvent.click(screen.getByTestId('feed-batch-refresh'));
  await waitFor(() => expect(repository.refreshSources).toHaveBeenCalledWith(['a', 'b']));
});

it('unsubscribes every selected feed after confirmation and clears selection, or keeps all when cancelled', async () => {
  prompts.requestAppConfirmation.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByTestId('feed-select-group-Tech'));

  fireEvent.click(screen.getByTestId('feed-batch-unsubscribe'));
  await waitFor(() => expect(prompts.requestAppConfirmation).toHaveBeenCalledTimes(1));
  expect(repository.removeSubscription).not.toHaveBeenCalled();
  expect(screen.getByTestId('feed-batch-bar')).toBeTruthy();

  fireEvent.click(screen.getByTestId('feed-batch-unsubscribe'));
  await waitFor(() => expect(repository.removeSubscription).toHaveBeenCalledWith('b'));
  expect(repository.removeSubscription).toHaveBeenCalledWith('a');
  await waitFor(() => expect(screen.queryByTestId('feed-batch-bar')).toBeNull());
});

it('acts only on checked rows the filter still shows', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ groupName: 'Tech', id: 'a', title: 'Alpha' }),
    subscription({ groupName: 'Tech', id: 'b', title: 'Beta' }),
    subscription({ groupName: null, id: 'c', lastError: 'HTTP 500', title: 'Gamma' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(checkbox('a'));
  fireEvent.click(checkbox('c'));
  expect(screen.getByTestId('feed-batch-count').textContent).toBe('2 selected');

  fireEvent.click(screen.getByTestId('feed-filter-failing'));
  expect(screen.queryByText('Alpha')).toBeNull();
  expect(screen.getByTestId('feed-batch-count').textContent).toBe('1 selected');
  fireEvent.click(screen.getByTestId('feed-batch-unsubscribe'));
  await waitFor(() => expect(repository.removeSubscription).toHaveBeenCalledWith('c'));
  expect(repository.removeSubscription).not.toHaveBeenCalledWith('a');
});

it('keeps the selection when unsubscribing fails partway so the rest can be retried', async () => {
  repository.removeSubscription.mockImplementation(async (id: string) => {
    if (id === 'b') throw new Error('locked');
  });
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(checkbox('a'));
  fireEvent.click(checkbox('b'));

  fireEvent.click(screen.getByTestId('feed-batch-unsubscribe'));
  await waitFor(() => expect(repository.removeSubscription).toHaveBeenCalledWith('b'));
  await waitFor(() => expect(screen.getByTestId('feed-batch-unsubscribe')).not.toBeDisabled());
  expect(screen.getByTestId('feed-batch-bar')).toBeTruthy();
});
