import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { CloudFetchingSettingsView } from '../../../../lib/platform/nativeFeedContract';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';

const repository = vi.hoisted(() => ({
  addSubscription: vi.fn(async () => ({ inserted: 2, subscription: { id: 'c', title: 'New feed' } })),
  countItems: vi.fn(),
  exportSubscriptions: vi.fn(async () => ({ count: 2 })),
  listRemoteSources: vi.fn(async (): Promise<Omit<FeedRemoteSource, 'siteUrl' | 'iconData'>[]> => [{
    fetcherDeviceKey: 'dev-studio', fetcherDeviceName: 'Studio Mac', fetcherGone: false,
    groupName: null, handoffRequested: false, id: 'r1', title: 'Remote feed'
  }]),
  listSubscriptions: vi.fn(),
  loadCloudFetchingSettings: vi.fn(async (): Promise<CloudFetchingSettingsView> => ({ backlog: false, cloudFailingSourceIds: [], enabled: false, hasToken: false, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: '' })),
  loadFetchSettings: vi.fn(async () => ({ allowPrivateNetwork: false, intervalMinutes: 30, refreshOnLaunch: true })),
  refreshAll: vi.fn(async () => [{ error: null, inserted: 1, sourceId: 'a' }]),
  refreshSources: vi.fn(async () => [{ error: null, inserted: 0, sourceId: 'a' }]),
  requestHandoffAll: vi.fn(async () => 2),
  updateSubscription: vi.fn(async () => null)
}));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));

const { FeedManagementPage } = await import('./FeedManagementPage');
const { openFeedManagement } = await import('./feedViewStore');

function subscription(patch: Partial<FeedSubscription>): FeedSubscription {
  return {
    allowPrivateNetwork: false, autoFullText: false, autoFullTextPaused: false, createdAt: '2026-12-01T00:00:00.000Z', etag: null,
    failureCount: 0, feedUrl: 'https://a.example/feed', gap: null, groupName: null, id: 'a', lastAttemptAt: new Date().toISOString(),
    lastError: null, lastModified: null, lastSuccessAt: new Date().toISOString(), localOnly: false, nextFetchAt: null,
    refreshIntervalMinutes: null, siteUrl: null, title: 'Alpha', ...patch
  } as FeedSubscription;
}

const ROW = (id: string) => document.querySelector(`[data-feed-subscription="${id}"]`);

beforeEach(() => {
  vi.clearAllMocks();
  repository.countItems.mockResolvedValue({ a: { count: 14, latestAt: new Date(Date.now() - 3_600_000 * 5).toISOString() }, q: { count: 3, latestAt: '2021-05-15T12:00:00.000Z' } });
  repository.listSubscriptions.mockResolvedValue([
    subscription({}),
    subscription({ failureCount: 2, feedUrl: 'http://127.0.0.1:1/feed.xml', id: 'b', lastError: 'net::ERR_CONNECTION_REFUSED', title: 'Probe' })
  ]);
});

it('keeps each row to name, post count and when the newest post came out', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  await waitFor(() => expect(ROW('a')?.textContent).toContain('14'));
  expect(ROW('a')?.textContent).toContain('5h');
  expect(ROW('b')?.textContent).toContain('—');
  expect(screen.queryByTestId('feed-auto-full-text')).toBeNull();
  expect(document.querySelector('[data-feed-interval]')).toBeNull();
  expect(screen.getByTestId('feed-management-body').className).toContain('max-w-[820px]');
});

it('shows the newest post as a short relative span with exact date on hover, keeping quiet healthy feeds free of errors', async () => {
  repository.listSubscriptions.mockResolvedValue([subscription({ id: 'q', lastSuccessAt: new Date().toISOString(), title: 'Quiet blog' })]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Quiet blog');
  await waitFor(() => expect(ROW('q')?.textContent).toMatch(/\d+y/));
  expect(document.querySelector('[data-feed-subscription-row="q"] [data-feed-last-post]')?.getAttribute('title')).toMatch(/2021/);
  expect(document.querySelector('[data-feed-subscription-row="q"] [data-feed-failure]')).toBeNull();
});

it('shows outline badges only for non-default settings and plain notes for full-text pause or cloud blocking', async () => {
  repository.loadCloudFetchingSettings.mockResolvedValueOnce({
    backlog: false, cloudFailingSourceIds: ['c'], enabled: true, hasToken: true, lastError: null, lastErrorKind: null, lastReceived: 0, lastRunAt: null, lastSyncAt: null, stalled: false, storageFull: false, url: ''
  });
  repository.listSubscriptions.mockResolvedValue([
    subscription({ id: 'plain', title: 'Plain' }),
    subscription({ autoFullText: true, id: 'custom', localOnly: true, refreshIntervalMinutes: 15, title: 'Custom' }),
    subscription({ autoFullText: true, autoFullTextPaused: true, id: 'c', title: 'Blocked' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Plain');
  expect(document.querySelector('[data-feed-subscription-row="plain"] [data-feed-badge]')).toBeNull();
  await waitFor(() => expect(document.querySelector('[data-feed-subscription-row="custom"] [data-feed-badge="local"]')?.textContent).toBe('Local'));
  expect(document.querySelector('[data-feed-subscription-row="custom"] [data-feed-badge="full"]')?.textContent).toBe('Full');
  expect(document.querySelector('[data-feed-subscription-row="custom"] [data-feed-badge="interval"]')?.textContent).toBe('15m');
  expect(document.querySelector('[data-feed-subscription-row="c"] [data-feed-status="full-text-paused"]')?.textContent).toBe('Full text paused');
  expect(document.querySelector('[data-feed-subscription-row="c"] [data-feed-status="buffer-cannot-fetch"]')?.textContent).toBe('Cloud blocked');
});

it('tags only a real fetch failure, in plain words, and tells a dead address from a hiccup', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ failureCount: 8, id: 'dead', lastError: 'HTTP 404', lastSuccessAt: '2026-11-01T00:00:00.000Z', title: 'Dead' }),
    subscription({ failureCount: 1, id: 'blip', lastError: 'HTTP 503', title: 'Blip' }),
    subscription({ id: 'ok', title: 'Fine' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Dead');
  const tag = (id: string) => document.querySelector(`[data-feed-subscription-row="${id}"] [data-feed-failure]`);
  expect(tag('dead')?.textContent).toBe('Can’t fetch');
  expect(tag('dead')?.getAttribute('data-feed-failure')).toBe('longTerm');
  expect(tag('dead')?.getAttribute('title')).toMatch(/Reason: HTTP 404/);
  expect(tag('blip')?.textContent).toBe('Failed for now');
  expect(tag('ok')).toBeNull();
  expect(document.querySelector('[data-feed-subscription-row="dead"]')?.className).not.toMatch(/destructive/);
});

it('switches between all subscriptions and the ones with issues, and searches by name', async () => {
  repository.listSubscriptions.mockResolvedValue([
    subscription({ groupName: 'Tech' }),
    subscription({ failureCount: 8, id: 'b', lastError: 'net::ERR_CONNECTION_REFUSED', lastSuccessAt: '2026-11-01T00:00:00.000Z', title: 'Probe' })
  ]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  fireEvent.click(screen.getByRole('button', { name: 'Open title search' }));
  const searchBox = screen.getByRole('search').querySelector('input')!;
  fireEvent.change(searchBox, { target: { value: 'tech' } });
  expect(screen.queryByText('Probe')).toBeNull();
  fireEvent.change(searchBox, { target: { value: '' } });
  expect(screen.getByTestId('feed-filter-failing').textContent).toBe('Issues 1');
  fireEvent.click(screen.getByTestId('feed-filter-failing'));
  expect(screen.queryByText('Alpha')).toBeNull();
  expect(screen.getByText('Probe')).toBeTruthy();
  fireEvent.click(screen.getByTestId('feed-filter-all'));
  expect(screen.getByText('Alpha')).toBeTruthy();
});

it('offers no issues switch while nothing fails', async () => {
  repository.listSubscriptions.mockResolvedValue([subscription({})]);
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(screen.queryByTestId('feed-filter-failing')).toBeNull();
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

it('keeps refresh all and OPML import/export inside the header overflow menu, and shows remote sources', async () => {
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  expect(screen.queryByRole('button', { name: /Import OPML/ })).toBeNull();
  expect(screen.queryByRole('button', { name: /Export OPML/ })).toBeNull();
  fireEvent.pointerDown(screen.getByTestId('feed-manage-more'), { button: 0, ctrlKey: false });
  expect(await screen.findByTestId('feed-manage-import-opml')).toBeTruthy();
  fireEvent.click(screen.getByTestId('feed-manage-refresh-all'));
  await waitFor(() => expect(repository.refreshAll).toHaveBeenCalledTimes(1));
  fireEvent.pointerDown(screen.getByTestId('feed-manage-more'), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByTestId('feed-manage-export-opml'));
  await waitFor(() => expect(repository.exportSubscriptions).toHaveBeenCalledTimes(1));
  expect(await screen.findByText('Remote feed')).toBeTruthy();
});

it('focuses the inline address field and clears it only after subscribing successfully', async () => {
  repository.addSubscription.mockRejectedValueOnce(new Error('Feed unavailable'));
  const openSettings = vi.fn();
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} onOpenSettings={openSettings} />);
  await screen.findByText('Alpha');

  const input = screen.getByRole('textbox', { name: 'Feed or website address' });
  const submit = screen.getByRole('button', { name: /^Subscribe$/ });
  expect(input).toHaveFocus();
  expect(submit).toBeDisabled();
  expect(screen.queryByRole('dialog')).toBeNull();

  fireEvent.change(input, { target: { value: ' https://new.example/rss ' } });
  fireEvent.click(submit);
  await waitFor(() => expect(submit).toBeEnabled());
  expect(input).toHaveValue(' https://new.example/rss ');
  expect(repository.addSubscription).toHaveBeenCalledWith('https://new.example/rss');

  fireEvent.click(submit);
  await waitFor(() => expect(input).toHaveValue(''));
  expect(screen.getByText('Alpha')).toBeVisible();
  fireEvent.pointerDown(screen.getByTestId('feed-manage-more'), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Feed settings…' }));
  expect(openSettings).toHaveBeenCalledTimes(1);
});

it('groups remote subscriptions by fetcher with one whole-computer takeover button and OPML claim when the fetcher left', async () => {
  const { AppConfirmationProvider } = await import('../../../shared/ui/AppConfirmationProvider');
  repository.listRemoteSources.mockResolvedValue([
    { fetcherDeviceKey: 'dev-studio', fetcherDeviceName: 'Studio Mac', fetcherGone: false, groupName: 'News', handoffRequested: false, id: 'r1', title: 'Remote one' },
    { fetcherDeviceKey: 'dev-studio', fetcherDeviceName: 'Studio Mac', fetcherGone: false, groupName: null, handoffRequested: false, id: 'r2', title: 'Remote two' },
    { fetcherDeviceKey: 'dev-old', fetcherDeviceName: 'Old Mac', fetcherGone: true, groupName: null, handoffRequested: false, id: 'r3', title: 'Gone feed' }
  ]);
  renderWithLocalization(<AppConfirmationProvider><FeedManagementPage onClose={() => undefined} /></AppConfirmationProvider>);
  await screen.findByText('Studio Mac · 2 subscriptions');
  expect(screen.getByText('Remote one')).toBeTruthy();
  expect(screen.getByText('Remote two')).toBeTruthy();
  expect(screen.getAllByRole('button', { name: 'Fetch all on this computer' })).toHaveLength(1);
  expect(screen.queryByRole('button', { name: 'Fetch on this computer' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Import OPML…' })).toBeTruthy();

  fireEvent.click(screen.getByRole('button', { name: 'Fetch all on this computer' }));
  const confirmButtons = await screen.findAllByRole('button', { name: 'Fetch all on this computer' });
  fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
  await waitFor(() => expect(repository.requestHandoffAll).toHaveBeenCalledWith('dev-studio'));
});

it('previews an OPML file as the management table and subscribes only after confirmation, leaving out unchecked feeds', async () => {
  const importSubscriptions = vi.fn(async () => ({ added: 1, existing: 0, failed: [], inserted: 3 }));
  Object.assign(repository, { importSubscriptions });
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  const opml = `<opml version="2.0"><body><outline text="News">
    <outline text="One" xmlUrl="https://one.example/feed"/><outline text="Two" xmlUrl="https://two.example/feed"/>
    <outline text="Alpha" xmlUrl="https://a.example/feed"/></outline></body></opml>`;
  const file = new File([opml], 'feeds.opml');
  Object.assign(file, { text: async () => opml });
  fireEvent.change(screen.getByTestId('feed-opml-file'), { target: { files: [file] } });
  await screen.findByTestId('feed-opml-preview');
  expect(ROW('a')).toBeNull();
  expect(screen.getByTestId('feed-select-group-News')).toBeTruthy();
  expect(importSubscriptions).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Two'));
  fireEvent.click(screen.getByRole('button', { name: 'Import 1' }));
  await screen.findByTestId('feed-opml-report');
  expect(importSubscriptions).toHaveBeenCalledWith([expect.objectContaining({ feedUrl: 'https://one.example/feed', groupName: 'News' })]);
});

it('points from the import report to the feeds that could not be fetched', async () => {
  const failed = [{ error: 'Feed server answered HTTP 503.', feedUrl: 'https://one.example/feed', title: 'One' }];
  Object.assign(repository, { importSubscriptions: vi.fn(async () => ({ added: 0, existing: 0, failed, inserted: 0 })) });
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} />);
  await screen.findByText('Alpha');
  const opml = '<opml version="2.0"><body><outline text="One" xmlUrl="https://one.example/feed"/></body></opml>';
  const file = new File([opml], 'feeds.opml');
  Object.assign(file, { text: async () => opml });
  fireEvent.change(screen.getByTestId('feed-opml-file'), { target: { files: [file] } });
  fireEvent.click(await screen.findByRole('button', { name: 'Import 1' }));
  expect((await screen.findByTestId('feed-opml-report')).textContent).toContain('Added 1 subscriptions');
  fireEvent.click(screen.getByRole('button', { name: 'View them' }));
  expect(screen.queryByTestId('feed-opml-report')).toBeNull();
});

it('opens the settings of the subscription it was asked to show, once, and leads to the web page rules', async () => {
  const onOpenWebPageRules = vi.fn();
  openFeedManagement('b');
  const { unmount } = renderWithLocalization(
    <FeedManagementPage onClose={() => undefined} onOpenSettings={() => undefined} onOpenWebPageRules={onOpenWebPageRules} />
  );
  expect(await screen.findByDisplayValue('Probe')).toBeInTheDocument();
  unmount();
  renderWithLocalization(<FeedManagementPage onClose={() => undefined} onOpenSettings={() => undefined} onOpenWebPageRules={onOpenWebPageRules} />);
  await screen.findByText('Probe');
  expect(screen.queryByDisplayValue('Probe')).toBeNull();
  fireEvent.pointerDown(screen.getByRole('button', { name: 'More actions' }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Web page rules…' }));
  expect(onOpenWebPageRules).toHaveBeenCalled();
});
