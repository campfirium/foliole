import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const repository = vi.hoisted(() => ({
  countItems: vi.fn(async () => ({})),
  listRemoteSources: vi.fn(async () => []),
  listSubscriptions: vi.fn(),
  loadCloudFetchingSettings: vi.fn(),
  loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })),
  refreshSources: vi.fn(async () => [{ error: null, inserted: 0, sourceId: 'a' }]),
  removeSubscription: vi.fn(async () => undefined),
  updateSubscription: vi.fn(async () => null)
}));
const prompts = vi.hoisted(() => ({ requestAppConfirmation: vi.fn(async () => true) }));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));
vi.mock('../../../shared/ui', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/ui')>()),
  requestAppConfirmation: prompts.requestAppConfirmation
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

function buffer(enabled: boolean) {
  return { backlog: false, cloudFailingSourceIds: [], enabled, hasToken: enabled, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: '' };
}

beforeEach(() => {
  vi.clearAllMocks();
  prompts.requestAppConfirmation.mockResolvedValue(true);
  repository.loadCloudFetchingSettings.mockResolvedValue(buffer(false));
  repository.listSubscriptions.mockResolvedValue([subscription({}), subscription({ feedUrl: 'https://b.example/feed', groupName: null, id: 'b', title: 'Beta' })]);
});

it('opens the centered edit dialog from a row with address, fetch status and isolated unsubscribe, with no redundant edit icon', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(document.querySelector('[data-feed-row-edit="a"]')).toBeNull();
  fireEvent.click(document.querySelector('[data-feed-row-open="a"]')!);
  const dialog = within(await screen.findByTestId('feed-subscription-edit'));
  expect(dialog.getByText('https://a.example/feed')).toBeTruthy();
  expect(dialog.getByTestId('feed-edit-copy-url')).toBeTruthy();
  expect(document.querySelector('[data-testid="feed-subscription-edit"] [data-feed-status="ok"]')?.textContent).toMatch(/Fetching fine · last fetched/);
  fireEvent.click(dialog.getByTestId('feed-edit-unsubscribe'));
  await waitFor(() => expect(repository.removeSubscription).toHaveBeenCalledWith('a'));
  await waitFor(() => expect(screen.queryByTestId('feed-subscription-edit')).toBeNull());
});

it('shows the failure reason inside the edit dialog and saves edits cleanly', async () => {
  repository.listSubscriptions.mockResolvedValue([subscription({ failureCount: 1, lastError: 'HTTP 503' })]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(document.querySelector('[data-feed-row-open="a"]')!);
  const dialog = within(await screen.findByTestId('feed-subscription-edit'));
  expect(document.querySelector('[data-testid="feed-subscription-edit"] [data-feed-status="failing"]')?.textContent).toMatch(/Reason: HTTP 503.*last success/);
  fireEvent.change(dialog.getByDisplayValue('Alpha'), { target: { value: 'Alpha news' } });
  fireEvent.click(dialog.getByTestId('feed-edit-auto-full-text'));
  fireEvent.click(dialog.getByTestId('feed-edit-save'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('a', {
    autoFullText: true, groupName: 'Tech', localOnly: false, refreshIntervalMinutes: null, title: 'Alpha news'
  }));
});

it('refreshes or unsubscribes a subscription directly from the row hover actions', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(document.querySelector('[data-feed-row-refresh="a"]')!);
  await waitFor(() => expect(repository.refreshSources).toHaveBeenCalledWith(['a']));
  fireEvent.click(document.querySelector('[data-feed-row-unsubscribe="a"]')!);
  await waitFor(() => expect(prompts.requestAppConfirmation).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(repository.removeSubscription).toHaveBeenCalledWith('a'));
});

it('hides the cloud switch while cloud fetching is off and shows it bound to allowing when on', async () => {
  const first = renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  await waitFor(() => expect(repository.loadCloudFetchingSettings).toHaveBeenCalled());
  fireEvent.click(document.querySelector('[data-feed-row-open="a"]')!);
  expect(screen.queryByTestId('feed-edit-allow-cloud')).toBeNull();
  first.unmount();

  repository.loadCloudFetchingSettings.mockResolvedValue(buffer(true));
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(document.querySelector('[data-feed-row-open="a"]')!);
  const allow = await screen.findByTestId('feed-edit-allow-cloud');
  expect(allow.getAttribute('aria-checked')).toBe('true');
  fireEvent.click(allow);
  fireEvent.click(screen.getByTestId('feed-edit-save'));
  await waitFor(() => expect(repository.updateSubscription).toHaveBeenCalledWith('a', expect.objectContaining({ localOnly: true })));
});
