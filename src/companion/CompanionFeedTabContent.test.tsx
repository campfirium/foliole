import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import {
  resetCompanionNavPreferencesForTests,
  setCompanionFeedEnabled,
  setCompanionSearchBarEnabled
} from '../shared/platform/companion/settings/companionNavPreferencesStore';

import { CompanionFeedTabContent, useCompanionDirectoryFeed } from './CompanionFeedContent';

vi.mock('../shared/localization/LocalizationProvider', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/localization/LocalizationProvider')>(),
  useTranslation: () => (key: string) => key
}));

const post = {
  author: null, contentKind: 'full', fetchedAt: '2026-12-02T00:00:00.000Z', id: 'post-1', imageUrl: null, isIgnored: false,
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
  setCompanionFeedItemState: feed.setState
}));
vi.mock('./CompanionReadableArticleSurface', () => ({
  ImmersiveReadableArticle: (props: { footer: ReactNode; onExit(): void; readableArticle: { content: string; title: string } }) =>
    <article><button type="button" onClick={props.onExit}>companion.back</button>
      <h1>{props.readableArticle.title}</h1><p>{props.readableArticle.content}</p>{props.footer}</article>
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
  resetCompanionNavPreferencesForTests();
  for (const mock of Object.values(feed)) mock.mockReset();
  feed.items.mockResolvedValue([post]);
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', updatedAt: post.fetchedAt });
  feed.setState.mockResolvedValue(['post-1']);
});

afterEach(() => {
  resetCompanionNavPreferencesForTests();
});

it('opens the bottom Feed tab directly on the flat all-posts stream and preserves filter on exit', async () => {
  render(<CompanionFeedTabContent onOpenTopic={vi.fn()} workspaceSync={null} />);
  expect(feed.sources).not.toHaveBeenCalled();
  expect(await screen.findByTestId('companion-feed-item-post-1')).toBeInTheDocument();
  expect(screen.getByTestId('companion-feed-search-input')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('radio', { name: 'desktop.feed.filter.all' }));
  fireEvent.change(screen.getByTestId('companion-feed-search-input'), { target: { value: 'riv' } });
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  expect(await screen.findByText('Body about rivers')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'all', keepIds: ['post-1'], query: 'riv' }));
});

it('hides the Feed inline search bar when toggled off in navigation preferences', async () => {
  await setCompanionSearchBarEnabled('feed', false);
  render(<CompanionFeedTabContent onOpenTopic={vi.fn()} workspaceSync={null} />);
  await screen.findByTestId('companion-feed-item-post-1');
  expect(screen.queryByTestId('companion-feed-search-input')).not.toBeInTheDocument();
});

it('hides the Directory Feed row when Feed is disabled', async () => {
  render(<DirectoryFeedHost />);
  expect(screen.getByTestId('companion-feed-entry')).toBeInTheDocument();

  await act(async () => {
    await setCompanionFeedEnabled(false);
  });
  expect(screen.queryByTestId('companion-feed-entry')).not.toBeInTheDocument();
});
