import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { useCompanionBodyLinks } from './CompanionNodeLinks';
import { CompanionSearchFeedArticle } from './CompanionSearchFeedArticle';
import { resetCompanionFeedCacheForTests } from './useCompanionFeed';

const external = vi.hoisted(() => ({ open: vi.fn() }));
vi.mock('../shared/platform/runtimeExternalNavigation', () => ({ openExternalUrl: external.open }));
const feed = vi.hoisted(() => ({ item: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/companionFeed', () => ({
  loadCompanionFeedItem: feed.item,
  loadCompanionFeedItemProgress: vi.fn(async () => null),
  loadCompanionFeedSources: vi.fn(async () => []),
  saveCompanionFeedItem: vi.fn(),
  saveCompanionFeedItemProgress: vi.fn(async () => false),
  setCompanionFeedItemsRead: vi.fn(async () => [])
}));
function Body() {
  const links = useCompanionBodyLinks();
  return <>{['https://example.com/guide', 'foliole://node/chapter'].map((href) =>
    <button key={href} onClick={() => links?.openAddress(href)} type="button">{href}</button>)}</>;
}
vi.mock('./CompanionReadableArticleSurface', () => ({ ImmersiveReadableArticle: () => <Body /> }));
vi.mock('./CompanionFeedTopicReader', () => ({
  FeedTopicReader: () => <section data-testid="saved-post"><Body /></section>,
  useFeedTopicArticle: (_sync: unknown, nodeId: string | null) => nodeId ? { nodeId } : null
}));

const workspaceSync = { state: { workspace_snapshot: {
  nodeOrder: ['chapter'], nodesById: { chapter: { id: 'chapter', content: '', hasContent: true, kind: 'topic', parentNodeId: null, title: 'Chapter' } }, trashedNodeIds: []
} } } as never;

beforeEach(() => {
  resetCompanionFeedCacheForTests();
  external.open.mockClear();
});

it.each(['none', 'saved'])('opens links in the text of a post (library state: %s)', async (libraryState) => {
  feed.item.mockResolvedValue({ content: 'Body', id: 'post-1', isRead: true, libraryState, sourceId: 's1', title: 'Rivers',
    topicNodeId: 'topic-1', url: 'https://example.com/1' });
  const onOpenTopic = vi.fn();
  render(<CompanionSearchFeedArticle itemId="post-1" onExit={vi.fn()} onOpenTopic={onOpenTopic} workspaceSync={workspaceSync} />);

  fireEvent.click(await screen.findByText('https://example.com/guide'));
  expect(external.open).toHaveBeenCalledExactlyOnceWith('https://example.com/guide');
  expect(screen.queryByTestId('saved-post') !== null).toBe(libraryState === 'saved');

  fireEvent.click(screen.getByText('foliole://node/chapter'));
  expect(onOpenTopic).toHaveBeenCalledExactlyOnceWith('chapter');
  expect(external.open).toHaveBeenCalledOnce();
});
