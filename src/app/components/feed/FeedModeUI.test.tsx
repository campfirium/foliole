import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemSummary, FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';

import { feedArticleMeta } from './FeedArticleReader';
import { FeedItemList } from './FeedListParts';
import { FeedListColumns } from './FeedModeColumns';
import type { FeedModeValue } from './FeedModeContext';
import { FeedModeDocument } from './FeedModeDocument';
import { closeFeedView, openFeedView, useFeedViewOpen } from './feedViewStore';

vi.mock('../../../shared/platform/desktop/feedRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/platform/desktop/feedRepository')>()),
  getFeedRepository: vi.fn(() => null)
}));


vi.mock('../../../features/editor/components/MarkdownEditor', () => ({
  MarkdownEditor: ({ value }: { value: string }) => <div data-testid="mock-markdown-editor">{value}</div>
}));

beforeAll(async () => {
  await preloadTranslationCatalog('en');
});

afterEach(() => {
  act(() => closeFeedView());
});

function makeSubscription(id: string, title: string, groupName: string | null): FeedSubscription {
  return {
    allowPrivateNetwork: false,
    autoFullText: false,
    autoFullTextPaused: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    etag: null,
    failureCount: 0,
    feedUrl: `https://${id}.example/feed`,
    groupName,
    id,
    lastAttemptAt: null,
    lastError: null,
    lastModified: null,
    lastSuccessAt: null,
    localOnly: false,
    nextFetchAt: null,
    refreshIntervalMinutes: null,
    siteUrl: null,
    title
  };
}

function makeItem(overrides: Partial<FeedItemSummary> = {}): FeedItemSummary {
  return {
    author: 'Simon Willison',
    contentKind: 'full',
    fetchedAt: '2026-12-08T10:00:00.000Z',
    id: 'item-1',
    imageUrl: null,
    isIgnored: false,
    isRead: false,
    libraryState: 'none',
    publishedAt: '2026-12-08T09:00:00.000Z',
    siteName: 'Simon Willison',
    sourceId: 's1',
    summary: 'Short summary.',
    title: 'Local-first storage',
    topicNodeId: 'node-feed-1',
    url: 'https://example.com/post-1',
    wordCount: 500,
    ...overrides
  };
}

function makeFeedModeValue(overrides: Partial<FeedModeValue['model']> = {}): FeedModeValue {
  const model = {
    addSubscription: vi.fn(async () => true),
    busy: false,
    currentId: null,
    filter: 'all' as const,
    groupName: null,
    ignoreCurrent: vi.fn(async () => undefined),
    items: [makeItem()],
    itemsLoaded: true,
    markAllRead: vi.fn(async () => undefined),
    query: '',
    refresh: vi.fn(async () => true),
    remoteSources: [],
    select: vi.fn(),
    setFilter: vi.fn(),
    setGroupName: vi.fn(),
    setQuery: vi.fn(),
    setSortDirection: vi.fn(),
    setSourceId: vi.fn(),
    sortDirection: 'desc' as const,
    sourceId: null,
    step: vi.fn(),
    subscriptionsLoaded: true,
    subscriptions: [
      makeSubscription('s1', 'Simon Willison', 'Tech'),
      makeSubscription('s2', 'Probe Feed', null)
    ],
    ...overrides
  };
  return {
    commands: {
      openNode: vi.fn(),
      openOriginal: vi.fn(),
      save: vi.fn(async () => undefined),
      setFlag: vi.fn(async () => undefined)
    },
    current: null,
    model,
    openSettings: vi.fn(),
    readerRef: { current: null },
    searchOpen: false,
    setSearchOpen: vi.fn()
  };
}

function OpenProbe() {
  return <span data-testid="feed-open-state">{String(useFeedViewOpen())}</span>;
}

it('exits Feed from the left column back button and collapses both named and ungrouped sections', () => {
  const feed = makeFeedModeValue();
  act(() => openFeedView());
  renderWithLocalization(
    <>
      <FeedListColumns feed={feed} />
      <OpenProbe />
    </>
  );

  const tree = within(screen.getByTestId('feed-subscription-column'));
  expect(tree.getByText('Tech')).toBeInTheDocument();
  expect(tree.getByText('Not in a group')).toBeInTheDocument();
  expect(tree.getByText('Simon Willison')).toBeInTheDocument();
  expect(tree.getByText('Probe Feed')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  expect(tree.queryByText('Simon Willison')).toBeNull();
  expect(tree.queryByText('Probe Feed')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  expect(tree.getByText('Simon Willison')).toBeInTheDocument();
  expect(tree.getByText('Probe Feed')).toBeInTheDocument();

  fireEvent.click(screen.getByTestId('feed-back-button'));
  expect(screen.getByTestId('feed-open-state')).toHaveTextContent('false');
});

it('hides subscriptions and groups without unread posts while the unread filter is on', async () => {
  const { getFeedRepository } = await import('../../../shared/platform/desktop/feedRepository');
  vi.mocked(getFeedRepository).mockReturnValue({
    countUnread: async () => ({ s2: 3 }),
    loadFetchSettings: async () => ({}),
    saveProgress: async () => undefined
  } as never);
  const feed = makeFeedModeValue({ filter: 'unread' });
  renderWithLocalization(<FeedListColumns feed={feed} />);
  const tree = within(screen.getByTestId('feed-subscription-column'));
  try {
    expect(await tree.findByText('Probe Feed')).toBeInTheDocument();
    expect(tree.queryByText('Simon Willison')).toBeNull();
    expect(tree.queryByText('Tech')).toBeNull();
  } finally {
    vi.mocked(getFeedRepository).mockReturnValue(null);
  }
});

it('places refresh before sort and toggles unread/all without a separate filter strip', () => {
  const feed = makeFeedModeValue({ filter: 'unread' });
  renderWithLocalization(<FeedListColumns feed={feed} />);

  const refreshButton = screen.getByRole('button', { name: 'Refresh all feeds' });
  const unreadToggle = screen.getByTestId('feed-unread-toggle');
  expect(refreshButton).toBeInTheDocument();
  expect(unreadToggle).toHaveAttribute('aria-pressed', 'true');

  fireEvent.click(unreadToggle);
  expect(feed.model.setFilter).toHaveBeenCalledWith('all');
});

it('renders unread contrast cleanly in the compact post list', () => {
  const onSelect = vi.fn();
  renderWithLocalization(
    <FeedItemList
      activeId="item-1"
      items={[
        makeItem({ id: 'item-1', isRead: false, title: 'Unread post' }),
        makeItem({ id: 'item-2', isRead: true, title: 'Read post' })
      ]}
      onSelect={onSelect}
    />
  );

  expect(screen.getAllByTestId('feed-unread-dot')).toHaveLength(1);
  fireEvent.click(screen.getByTestId('feed-post-row-item-2'));
  expect(onSelect).toHaveBeenCalledWith('item-2');
});

it('omits reading time, deduplicates identical author/site, and shows pure icon actions in the reader header', async () => {
  const fullItem: FeedItemWithLibraryMatch = {
    ...makeItem({ author: 'Simon Willison', siteName: 'Simon Willison', wordCount: 1000 }),
    content: 'Body text.',
    fetchedHere: true,
    readwiseNodeId: null,
    scrollRatio: null,
    autoFullText: false,
    updatedAt: '2026-12-08T10:00:00.000Z'
  };
  const meta = feedArticleMeta(fullItem, 'en', ((key: string) => key) as never);
  expect(meta).not.toContain('readingTime');
  expect(meta.match(/Simon Willison/g)).toHaveLength(1);

  const onToggleRead = vi.fn();
  const onToggleIgnored = vi.fn();
  const onSave = vi.fn();
  renderWithLocalization(
    <AppearanceSettingsProvider>
      <FeedModeDocument
        item={fullItem}
        onEditorReady={vi.fn()}
        onOpenNode={vi.fn()}
        onOpenOriginal={vi.fn()}
        onSave={onSave}
        onSelect={vi.fn()}
        onToggleIgnored={onToggleIgnored}
        onToggleRead={onToggleRead}
      />
    </AppearanceSettingsProvider>
  );

  fireEvent.click(screen.getByTestId('feed-read-toggle'));
  expect(onToggleRead).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('button', { name: 'Ignore' })).toBeNull();
  fireEvent.pointerDown(screen.getByRole('button', { name: /More actions/ }), { button: 0, ctrlKey: false });
  fireEvent.click(await screen.findByTestId('feed-ignore-toggle'));
  expect(onToggleIgnored).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('mock-markdown-editor').textContent).toContain('# Local-first storage');
});

it('opens the subscription and group context menus and the edit dialog from the Feed tree', () => {
  const feed = makeFeedModeValue();
  act(() => openFeedView());
  renderWithLocalization(<FeedListColumns feed={feed} />);
  const tree = within(screen.getByTestId('feed-subscription-column'));

  fireEvent.contextMenu(tree.getByText('Tech'));
  expect(screen.getByText('Rename group')).toBeInTheDocument();
  expect(screen.queryByText('Unsubscribe')).toBeNull();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

  fireEvent.contextMenu(tree.getByText('Simon Willison'));
  for (const label of ['Mark all as read', 'Refresh now', 'Edit…', 'Copy feed address', 'Unsubscribe']) {
    expect(screen.getByText(label)).toBeInTheDocument();
  }
  expect(screen.queryByText('Open website')).toBeNull();
  fireEvent.click(screen.getByText('Edit…'));
  const dialog = within(screen.getByTestId('feed-subscription-edit'));
  expect(dialog.getByDisplayValue('Simon Willison')).toBeInTheDocument();
  expect(dialog.getByDisplayValue('Tech')).toBeInTheDocument();
});

it('adds a subscription from the centered palette opened by the tree header +', async () => {
  const feed = makeFeedModeValue();
  act(() => openFeedView());
  renderWithLocalization(<FeedListColumns feed={feed} />);

  fireEvent.click(screen.getByRole('button', { name: 'Add subscription' }));
  const palette = within(screen.getByTestId('feed-add-palette'));
  expect(palette.getByText('Import OPML…')).toBeInTheDocument();
  expect(palette.getByText('Feed settings…')).toBeInTheDocument();
  expect(palette.queryByText('Subscribe')).toBeNull();

  fireEvent.change(palette.getByRole('textbox', { name: 'Feed or website address' }), { target: { value: ' https://example.com/feed ' } });
  // The local-network switch lives in Feed settings now, not in the palette.
  expect(palette.queryByRole('switch')).toBeNull();
  fireEvent.keyDown(palette.getByRole('textbox', { name: 'Feed or website address' }), { key: 'Enter' });
  expect(feed.model.addSubscription).toHaveBeenCalledWith('https://example.com/feed');
  await act(async () => undefined);
  expect(screen.queryByTestId('feed-add-palette')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Add subscription' }));
  fireEvent.click(within(screen.getByTestId('feed-add-palette')).getByText('Feed settings…'));
  expect(feed.openSettings).toHaveBeenCalled();
  expect(screen.queryByTestId('feed-add-palette')).toBeNull();
});

it('keeps folded groups and brings the open post back into view when Feed is opened again', () => {
  const scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView;
  const first = renderWithLocalization(<FeedListColumns feed={makeFeedModeValue()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  first.unmount();

  const second = renderWithLocalization(<FeedListColumns feed={makeFeedModeValue({ currentId: 'post-2', items: [makeItem({ id: 'post-1' }), makeItem({ id: 'post-2' })] })} />);
  expect(within(screen.getByTestId('feed-subscription-column')).queryByText('Simon Willison')).toBeNull();
  const list = screen.getByTestId('feed-item-list');
  expect(scrollIntoView.mock.contexts.some((row) => list.contains(row as Node) && (row as HTMLElement).dataset.active === 'true')).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Expand all' }));
  second.unmount();
});
