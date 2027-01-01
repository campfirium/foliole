import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Fragment, type ReactNode } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';

import { useCompanionDirectoryFeed } from './CompanionFeedContent';
import type { CompanionReadingPageChrome } from './companionReadableArticleProps';
import { resetCompanionFeedCacheForTests } from './useCompanionFeed';

vi.mock('../shared/localization/LocalizationProvider', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/localization/LocalizationProvider')>(),
  useTranslation: () => (key: string) => key
}));

const preview = vi.hoisted(() => ({ visible: true }));
vi.mock('../shared/config/featurePreviews', () => ({ isInternalFeaturePreviewBuild: () => preview.visible }));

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
  ImmersiveReadableArticle: (props: {
    annotationDraft?: boolean; footer: ReactNode; onCreateSelectionAnnotation?(kind: string, payload: unknown): Promise<unknown>;
    onExit(): void; pageChrome: CompanionReadingPageChrome; readableArticle: { content: string };
  }) =>
    <article data-draft={props.annotationDraft ? 'yes' : 'no'}><button type="button" onClick={props.onExit}>companion.back</button>
      {props.pageChrome.render({ visible: true, openAppearance: vi.fn(), openSearch: vi.fn() })}{props.pageChrome.leading}
      <p>{props.readableArticle.content}</p>
      {props.onCreateSelectionAnnotation
        ? <button type="button" onClick={() => void props.onCreateSelectionAnnotation!('highlight', { entries: [] })}>annotate</button> : null}
      {props.footer}</article>
}));
const firstAnnotation = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('./companionFeedFirstAnnotation', async (importOriginal) => ({
  ...await importOriginal<typeof import('./companionFeedFirstAnnotation')>(),
  annotateFeedPostFirst: firstAnnotation.run
}));

const external = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: external.open }));
// jsdom has no layout, so the list draws every row here instead of the ones near the view.
vi.mock('../shared/ui/VirtualListSurface', () => ({
  VirtualListSurface: (props: { getItemKey(item: unknown): string; items: unknown[]; renderItem(item: unknown): ReactNode }) =>
    <>{props.items.map((item) => <Fragment key={props.getItemKey(item)}>{props.renderItem(item)}</Fragment>)}</>
}));

const topic = vi.hoisted(() => ({ article: null as { nodeId: string; title: string } | null }));
vi.mock('./CompanionFeedTopicReader', () => ({
  FeedTopicReader: (props: { article: { nodeId: string }; footer: ReactNode }) =>
    <article data-testid="feed-topic-reader" data-node-id={props.article.nodeId}>{props.footer}</article>,
  useFeedTopicArticle: (_sync: unknown, nodeId: string | null) => nodeId && topic.article?.nodeId === nodeId ? topic.article : null
}));
const workspaceSync = { state: { workspace_snapshot: null } } as never;

function Directory(props: { onSelectNode(nodeId: string): void; sync?: boolean }) {
  const directoryFeed = useCompanionDirectoryFeed(props.onSelectNode, props.sync === false ? null : workspaceSync);
  return <>{directoryFeed.entry}{directoryFeed.page}</>;
}

beforeEach(() => {
  resetCompanionFeedCacheForTests();
  preview.visible = true;
  topic.article = null;
  firstAnnotation.run.mockReset();
  for (const mock of Object.values(feed)) mock.mockReset();
  feed.sources.mockResolvedValue([{ fetcherDeviceName: 'Mac', fetcherGone: false, groupName: 'Tech', id: 'source-1',
    siteUrl: null, title: 'Example', unreadCount: 1 }]);
  feed.items.mockResolvedValue([post]);
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', updatedAt: post.fetchedAt });
  feed.setState.mockResolvedValue(['post-1']);
  feed.save.mockResolvedValue({ nodeId: 'feed-topic-post-1', status: 'created' });
});

it('opens a subscription, reads a post, marks it read and saves it to the Inbox', async () => {
  render(<Directory onSelectNode={vi.fn()} />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  expect(feed.items).toHaveBeenLastCalledWith({ filter: 'unread', limit: 500, query: '', sourceId: 'source-1' });

  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  expect(await screen.findByText('Body about rivers')).toBeInTheDocument();
  expect(feed.setState).toHaveBeenCalledWith(['post-1'], true);

  fireEvent.click(screen.getByRole('button', { name: 'companion.reading.more' }));
  fireEvent.click(await screen.findByRole('button', { name: 'desktop.feed.openOriginal' }));
  expect(external.open).toHaveBeenCalledWith('https://example.com/1');

  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.reader.save' }));
  await waitFor(() => expect(feed.save).toHaveBeenCalledWith('post-1'));
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
});

it('walks the list order frozen when reading began and ends with a way back', async () => {
  const second = { ...post, id: 'post-2', title: 'Lakes' };
  feed.items.mockResolvedValue([post, second]);
  feed.item.mockImplementation(async (id: string) => ({ ...(id === 'post-2' ? second : post), content: `Body of ${id}`,
    updatedAt: post.fetchedAt }));
  render(<Directory onSelectNode={vi.fn()} />);
  await openPost();
  await screen.findByText('Body of post-1');

  feed.items.mockResolvedValue([]);
  fireEvent.click(screen.getAllByRole('button', { name: 'desktop.feed.reader.next' })[0]!);
  expect(await screen.findByText('Body of post-2')).toBeInTheDocument();
  expect(feed.setState).toHaveBeenCalledWith(['post-2'], true);

  fireEvent.click(screen.getAllByRole('button', { name: 'desktop.feed.reader.backToList' })[0]!);
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'unread', keepIds: ['post-2'], limit: 500, query: '', sourceId: 'source-1' }));
});

it('keeps the list filter and search after returning from a post, and keeps that post listed', async () => {
  render(<Directory onSelectNode={vi.fn()} />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /desktop.feed.allFeeds/ }));
  fireEvent.click(await screen.findByRole('button', { name: 'desktop.feed.showUnreadOnly' }));
  fireEvent.click(screen.getByRole('button', { name: 'desktop.feed.search' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'desktop.feed.search' }), { target: { value: 'riv' } });
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  await screen.findByText('Body about rivers');

  fireEvent.click(screen.getByRole('button', { name: 'companion.back' }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'all', keepIds: ['post-1'], limit: 500, query: 'riv' }));
  expect(screen.getByRole('button', { name: 'desktop.feed.showUnreadOnly' })).toHaveAttribute('aria-pressed', 'false');
  expect(screen.getByRole('searchbox', { name: 'desktop.feed.search' })).toHaveValue('riv');

  fireEvent.click(screen.getByRole('button', { name: 'shared.close' }));
  await waitFor(() => expect(feed.items).toHaveBeenLastCalledWith({ filter: 'all', limit: 500, query: '' }));
  expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
});

it('opens the saved Topic in the library from a saved post', async () => {
  feed.item.mockResolvedValue({ ...post, content: 'Body', libraryState: 'saved', updatedAt: post.fetchedAt });
  const onSelectNode = vi.fn();
  render(<Directory onSelectNode={onSelectNode} />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
  fireEvent.click(await screen.findByRole('button', { name: 'desktop.feed.openInLibrary' }));
  expect(onSelectNode).toHaveBeenCalledWith('feed-topic-post-1');
  expect(screen.queryByTestId('companion-feed')).not.toBeInTheDocument();
});

it('tells a phone without subscriptions that they come from a computer', async () => {
  feed.sources.mockResolvedValue([]);
  render(<Directory onSelectNode={vi.fn()} />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  expect(await screen.findByText('desktop.feed.noSyncedSubscriptions')).toBeInTheDocument();
});

it('shows the Feed row in release builds', () => {
  preview.visible = false;
  render(<Directory onSelectNode={vi.fn()} />);
  expect(screen.getByTestId('companion-feed-entry')).toBeInTheDocument();
});

async function openPost() {
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /Example/ }));
  fireEvent.click(await screen.findByTestId('companion-feed-item-post-1'));
}

it('reads a saved post as its library Topic inside the Feed page and keeps the post actions', async () => {
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', libraryState: 'saved', updatedAt: post.fetchedAt });
  topic.article = { nodeId: 'feed-topic-post-1', title: 'Rivers' };
  render(<Directory onSelectNode={vi.fn()} />);
  await openPost();
  expect((await screen.findByTestId('feed-topic-reader')).dataset.nodeId).toBe('feed-topic-post-1');
  expect(screen.getByTestId('companion-feed-actions')).toBeInTheDocument();
  expect(screen.queryByText('Body about rivers')).not.toBeInTheDocument();
});

it('shows the post text until its Topic is loaded, and for an unsaved post', async () => {
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', libraryState: 'saved', updatedAt: post.fetchedAt });
  render(<Directory onSelectNode={vi.fn()} />);
  await openPost();
  expect(await screen.findByText('Body about rivers')).toBeInTheDocument();
  expect(screen.queryByTestId('feed-topic-reader')).not.toBeInTheDocument();
});

it('keeps the post text when the Feed page has no workspace to read the Topic from', async () => {
  feed.item.mockResolvedValue({ ...post, content: 'Body about rivers', libraryState: 'saved', updatedAt: post.fetchedAt });
  topic.article = { nodeId: 'feed-topic-post-1', title: 'Rivers' };
  render(<Directory onSelectNode={vi.fn()} sync={false} />);
  await openPost();
  expect(await screen.findByText('Body about rivers')).toBeInTheDocument();
});

it('offers annotating an unsaved post and re-reads it after the first annotation saved it', async () => {
  firstAnnotation.run.mockResolvedValue('annotation-1');
  render(<Directory onSelectNode={vi.fn()} />);
  await openPost();
  const calls = feed.item.mock.calls.length;
  fireEvent.click(await screen.findByRole('button', { name: 'annotate' }));
  await waitFor(() => expect(firstAnnotation.run).toHaveBeenCalledTimes(1));
  expect(firstAnnotation.run.mock.calls[0]![0]).toMatchObject({ kind: 'highlight', postContent: 'Body about rivers', postId: 'post-1' });
  await waitFor(() => expect(feed.item.mock.calls.length).toBeGreaterThan(calls));
});

it('tells the reader when the first annotation could not be placed, and still re-reads the post', async () => {
  const { FeedAnnotationLocateError } = await import('./companionFeedFirstAnnotation');
  firstAnnotation.run.mockRejectedValue(new FeedAnnotationLocateError());
  render(<Directory onSelectNode={vi.fn()} />);
  await openPost();
  fireEvent.click(await screen.findByRole('button', { name: 'annotate' }));
  expect(await screen.findByRole('status')).toHaveTextContent('desktop.feed.annotateNotLocated');
});

it('keeps an unsaved post read-only when the Feed page has no workspace', async () => {
  render(<Directory onSelectNode={vi.fn()} sync={false} />);
  await openPost();
  await screen.findByText('Body about rivers');
  expect(screen.queryByRole('button', { name: 'annotate' })).not.toBeInTheDocument();
});

it('loads the next page once its end row is drawn', async () => {
  const posts = Array.from({ length: 700 }, (_, index) => ({ ...post, id: `post-${index}`, title: `Post ${index}` }));
  feed.items.mockImplementation(async (query: { limit?: number }) => posts.slice(0, query.limit ?? 500));
  render(<Directory onSelectNode={vi.fn()} />);
  fireEvent.click(screen.getByTestId('companion-feed-entry'));
  fireEvent.click(await screen.findByRole('button', { name: /desktop.feed.allFeeds/ }));
  // Every row is drawn here (see the list mock above), so the end row asks for the next page at once.
  expect(await screen.findByText('Post 699')).toBeInTheDocument();
  expect(feed.items).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 1000 }));
  expect(screen.queryByTestId('load-more-row')).toBeNull();
});
