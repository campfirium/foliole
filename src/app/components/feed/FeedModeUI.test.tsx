import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { AppearanceSettingsProvider } from '../../../features/settings/context/AppearanceSettingsProvider';
import { renderWithLocalization } from '../../../shared/localization/testLocalization';
import { preloadTranslationCatalog } from '../../../shared/localization/translations';
import { useAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { FeedItemList } from './FeedListParts';
import { makeFeedModeValue, makeItem } from './feedMode.testSupport';
import { FeedListColumns } from './FeedModeColumns';
import { FeedModeDocument } from './FeedModeDocument';
import { closeFeedView, openFeedView, useFeedManaging, useFeedViewOpen } from './feedViewStore';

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

function OpenProbe() {
  return <span data-testid="feed-open-state">{String(useFeedViewOpen())}</span>;
}

it('exits Feed from the left column back button and collapses groups while ungrouped feeds stay at the top level', () => {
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
  expect(tree.queryByText('Not in a group')).toBeNull();
  expect(tree.getByText('Simon Willison')).toBeInTheDocument();
  expect(tree.getByText('Probe Feed')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
  expect(tree.queryByText('Simon Willison')).toBeNull();
  expect(tree.getByText('Probe Feed')).toBeInTheDocument();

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

function Notice() {
  return <p>{useAppRuntimeNotice()?.message}</p>;
}

it('puts article actions in the toolbar and offers a single read toggle', async () => {
  const fullItem: FeedItemWithLibraryMatch = {
    ...makeItem({ author: 'Simon Willison', siteName: 'Simon Willison', wordCount: 1000 }),
    content: 'Body text.',
    contentKind: 'summary',
    fetchedHere: true,
    readwiseNodeId: null,
    scrollRatio: null,
    autoFullText: false,
    updatedAt: '2026-12-08T10:00:00.000Z'
  };
  const onToggleRead = vi.fn();
  const onOpenOriginal = vi.fn();
  const props = { onToggleRead, onOpenOriginal, onEditorReady: vi.fn(), onOpenNode: vi.fn(), onSave: vi.fn(), onSelect: vi.fn() };
  const reader = (item: FeedItemWithLibraryMatch) => (
    <AppearanceSettingsProvider>
      <FeedModeDocument {...props} item={item} />
      <Notice />
    </AppearanceSettingsProvider>
  );
  const { getFeedRepository } = await import('../../../shared/platform/desktop/feedRepository');
  const fetchFullText = vi.fn(async () => ({ message: null, status: 'not_longer' }));
  vi.mocked(getFeedRepository).mockReturnValue({ fetchFullText, saveProgress: vi.fn(async () => undefined) } as never);
  try {
    const { rerender } = renderWithLocalization(reader(fullItem));
    const fetchButton = screen.getByRole('button', { name: 'Fetch full text' });
    await act(async () => fireEvent.click(fetchButton));
    expect(fetchFullText).toHaveBeenCalledWith(fullItem.id);
    expect(await screen.findByText('The web page has no more text than this post.')).toBeInTheDocument();
    fetchFullText.mockResolvedValueOnce({ message: null, rule: { scope: 'x.example', status: 'missed' }, status: 'updated' } as never);
    await act(async () => fireEvent.click(fetchButton));
    expect(await screen.findByText(/custom rule for this website found nothing/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open original' }));
    expect(onOpenOriginal).toHaveBeenCalledOnce();
    expect(screen.queryByRole('button', { name: /More actions|Ignore/ })).toBeNull();
    expect(screen.getByTestId('mock-markdown-editor').textContent).toContain('# Local-first storage');

    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    rerender(reader({ ...fullItem, fetchedHere: false, isRead: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Mark as unread' }));
    expect(onToggleRead).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'Fetch full text' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Open original' })).toBeInTheDocument();

    rerender(reader({ ...fullItem, contentKind: 'full' }));
    expect(screen.queryByRole('button', { name: 'Fetch full text' })).toBeNull();

    rerender(reader({ ...fullItem, url: null }));
    expect(screen.queryByRole('button', { name: 'Open original' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Fetch full text' })).toBeNull();
  } finally {
    vi.mocked(getFeedRepository).mockReturnValue(null);
  }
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

function ManagementProbe() {
  return <span data-testid="feed-managing">{String(useFeedManaging())}</span>;
}

it('opens subscription management directly from the tree header plus', () => {
  act(() => openFeedView());
  renderWithLocalization(<><FeedListColumns feed={makeFeedModeValue()} /><ManagementProbe /></>);

  expect(screen.getByTestId('feed-managing')).toHaveTextContent('false');
  fireEvent.click(screen.getByRole('button', { name: 'Add subscription' }));
  expect(screen.getByTestId('feed-managing')).toHaveTextContent('true');
  expect(screen.queryByRole('menu')).toBeNull();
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
