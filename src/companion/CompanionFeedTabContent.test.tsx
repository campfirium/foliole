import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  resetCompanionNavPreferencesForTests,
  setCompanionFeedEnabled
} from '../shared/platform/companion/settings/companionNavPreferencesStore';

import { CompanionFeedTabContent, useCompanionDirectoryFeed } from './CompanionFeedContent';
import { resetCompanionFeedTreeMemoryForTests } from './CompanionFeedTree';
import { resetCompanionFeedCacheForTests } from './useCompanionFeed';

vi.mock('../shared/localization/LocalizationProvider', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/localization/LocalizationProvider')>(),
  useTranslation: () => (key: string) => key
}));

const post = {
  author: null, contentKind: 'full', fetchedAt: '2026-12-02T00:00:00.000Z', id: 'post-1', imageUrl: null,
  isRead: false, libraryState: 'none', publishedAt: '2026-12-02T00:00:00.000Z', siteName: 'Example', sourceId: 'source-1',
  summary: 'About rivers', title: 'Rivers', topicNodeId: 'feed-topic-post-1', url: 'https://example.com/1', wordCount: 3
};

const feed = vi.hoisted(() => ({
  item: vi.fn(), items: vi.fn(), markAll: vi.fn(), save: vi.fn(), setState: vi.fn(), sources: vi.fn()
}));
vi.mock('../shared/platform/companion/runtime/companionFeed', () => ({
  loadCompanionFeedItem: feed.item,
  loadCompanionFeedItemProgress: vi.fn(async () => null),
  loadCompanionFeedItems: feed.items,
  loadCompanionFeedSources: feed.sources,
  markAllCompanionFeedItemsRead: feed.markAll,
  saveCompanionFeedItem: feed.save,
  saveCompanionFeedItemProgress: vi.fn(async () => false),
  setCompanionFeedItemsRead: feed.setState
}));
vi.mock('./CompanionReadableArticleSurface', () => ({
  ImmersiveReadableArticle: (props: { footer: ReactNode; onExit(): void; readableArticle: { content: string } }) =>
    <article><button type="button" onClick={props.onExit}>companion.back</button>
      <p>{props.readableArticle.content}</p>{props.footer}</article>
}));
vi.mock('./CompanionFeedTopicReader', () => ({
  FeedTopicReader: () => null,
  useFeedTopicArticle: () => null
}));

function DirectoryFeedHost() {
  const directoryFeed = useCompanionDirectoryFeed(vi.fn(), null);
  return <>{directoryFeed.entry}{directoryFeed.page}</>;
}

beforeEach(() => {
  resetCompanionFeedCacheForTests();
  resetCompanionNavPreferencesForTests();
  resetCompanionFeedTreeMemoryForTests();
  for (const mock of Object.values(feed)) mock.mockReset();
  feed.items.mockResolvedValue([post]);
  feed.sources.mockResolvedValue([{ fetcherDeviceName: 'Mac', fetcherGone: false, groupName: null, iconData: null,
    id: 'source-1', siteUrl: null, title: 'Example', unreadCount: 1 }]);
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', updatedAt: post.fetchedAt });
  feed.setState.mockResolvedValue(['post-1']);
});

afterEach(() => {
  resetCompanionNavPreferencesForTests();
});

it('opens the bottom Feed tab directly on the flat all-posts stream and preserves filter on exit', async () => {
  render(<CompanionFeedTabContent onOpenTopic={vi.fn()} workspaceSync={null} />);
  expect(await screen.findByTestId('companion-feed-item-post-1')).toBeInTheDocument();
  expect(screen.queryByTestId('companion-feed-search-input')).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.showUnreadOnly' }));
  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.search' }));
  fireEvent.change(screen.getByTestId('companion-feed-search-input'), { target: { value: 'riv' } });
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  expect(await screen.findByText('Body about rivers')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'all', keepIds: ['post-1'], limit: 500, query: 'riv' }));
});

it('opens the subscription tree from the stream and returns to it for all posts', async () => {
  render(<CompanionFeedTabContent onOpenTopic={vi.fn()} workspaceSync={null} />);
  fireEvent.click(await screen.findByRole('button', { name: 'desktop.feed.subscriptions' }));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'unread', limit: 500, query: '', sourceId: 'source-1' }));
  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  fireEvent.click(await screen.findByRole('button', { name: /desktop.feed.allFeeds/ }));
  expect(screen.getByTestId('companion-feed-tab')).toBeInTheDocument();
  expect(screen.queryByTestId('companion-feed')).not.toBeInTheDocument();
});

it('shows what it last had while a page it returns to is still loading', async () => {
  render(<CompanionFeedTabContent onOpenTopic={vi.fn()} workspaceSync={null} />);
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  expect(screen.queryByText('companion.search.loading')).not.toBeInTheDocument();
  await screen.findByText('Body about rivers');

  feed.items.mockReturnValue(new Promise(() => undefined));
  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  expect(screen.getByTestId('companion-feed-item-post-1')).toBeInTheDocument();
});

const source = (id: string, groupName: string | null, unreadCount: number, title: string) =>
  ({ fetcherDeviceName: 'Mac', fetcherGone: true, groupName, iconData: null, id, siteUrl: null, title, unreadCount });

it('folds groups, opens a whole group as one list and filters the tree to unread subscriptions', async () => {
  feed.sources.mockResolvedValue([source('source-1', 'Tech', 2, 'Alpha'), source('source-2', 'Tech', 0, 'Beta'),
    source('source-3', null, 1, 'Loose')]);
  render(<DirectoryFeedHost />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  await screen.findByRole('button', { name: /Alpha/ });
  expect(screen.queryByRole('button', { name: /Beta/ })).not.toBeInTheDocument();
  expect(screen.queryByText('desktop.feed.fetcherGoneShort')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.showUnreadOnly' }));
  expect(screen.getByRole('button', { name: /Beta/ })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.collapseGroup' }));
  expect(screen.queryByRole('button', { name: /Alpha/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Loose/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'desktop.nodeList.expandAll' }));
  expect(screen.getByRole('button', { name: /Alpha/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'desktop.nodeList.collapseAll' }));

  fireEvent.click(screen.getByRole('button', { name: /^Tech/ }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'unread', groupName: 'Tech', limit: 500, query: '' }));
  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  expect(await screen.findByRole('button', { name: 'desktop.feed.expandGroup' })).toBeInTheDocument();
});

it('marks the whole list read from the menu and undoes it', async () => {
  feed.markAll.mockResolvedValue(['post-1']);
  render(<DirectoryFeedHost />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  await screen.findByTestId('companion-feed-item-post-1');
  fireEvent.click(screen.getByRole('button', { name: 'companion.browse.more' }));
  fireEvent.click(await screen.findByRole('button', { name: 'desktop.feed.markAllRead' }));
  expect(await screen.findByText('desktop.feed.markedAllRead')).toBeInTheDocument();
  expect(feed.markAll).toHaveBeenCalledWith({ filter: 'unread', query: '', sourceId: 'source-1' });
  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.undo' }));
  await waitFor(() => expect(feed.setState).toHaveBeenCalledWith(['post-1'], false));
});

it('marks a saved post with a bookmark in the list instead of the unread dot', async () => {
  feed.items.mockResolvedValue([{ ...post, libraryState: 'saved' }]);
  render(<DirectoryFeedHost />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  expect(await screen.findByTestId('companion-feed-saved-mark')).toBeInTheDocument();
  expect(screen.queryByTestId('companion-feed-unread-dot')).not.toBeInTheDocument();
});

it('hides the Directory Feed row when Feed is disabled', async () => {
  render(<DirectoryFeedHost />);
  expect(screen.getByTestId('companion-feed-entry')).toBeInTheDocument();

  await act(async () => {
    await setCompanionFeedEnabled(false);
  });
  expect(screen.queryByTestId('companion-feed-entry')).not.toBeInTheDocument();
});
