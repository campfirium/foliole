// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';

import { useFeedArticleCommands } from './feedArticleActions';

const repository = vi.hoisted(() => ({ fetchFullText: vi.fn(), saveToLibrary: vi.fn() }));
const ui = vi.hoisted(() => ({ confirm: vi.fn(), notice: vi.fn() }));
vi.mock('../../../shared/platform/desktop/feedRepository', () => ({ getFeedRepository: () => repository }));
vi.mock('../../../shared/ui/appConfirmation', () => ({ requestAppConfirmation: ui.confirm }));
vi.mock('../../../shared/ui/AppRuntimeNotice', () => ({ showAppRuntimeNotice: ui.notice }));

const t = (key: string) => key;
const post = {
  autoFullText: false, contentKind: 'summary', fetchedHere: true, id: 'post-1', libraryState: 'none', readwiseNodeId: null,
  topicNodeId: 'feed-topic-post-1', url: 'https://example.com/1'
} as unknown as FeedItemWithLibraryMatch;

function save(item: FeedItemWithLibraryMatch, onOpenNode = vi.fn()) {
  const { result } = renderHook(() => useFeedArticleCommands(t, onOpenNode));
  return act(() => result.current.save(item));
}

beforeEach(() => {
  for (const mock of [...Object.values(repository), ...Object.values(ui)]) mock.mockReset();
  repository.saveToLibrary.mockResolvedValue({ nodeId: 'feed-topic-post-1', status: 'created' });
});

it('asks on the fetching computer and fetches the full text before saving', async () => {
  ui.confirm.mockResolvedValue(true);
  repository.fetchFullText.mockResolvedValue({ message: null, status: 'updated' });
  await save(post);
  expect(ui.confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'desktop.feed.fullText.askTitle' }));
  expect(repository.fetchFullText).toHaveBeenCalledWith('post-1');
  expect(repository.fetchFullText.mock.invocationCallOrder[0]).toBeLessThan(repository.saveToLibrary.mock.invocationCallOrder[0]!);
  expect(ui.notice).toHaveBeenLastCalledWith('desktop.feed.savedNotice', 'success', expect.objectContaining({ label: 'desktop.feed.openInLibrary' }));
});

it('saves the summary when that is the choice, or when the site refuses', async () => {
  ui.confirm.mockResolvedValue(false);
  await save(post);
  expect(repository.fetchFullText).not.toHaveBeenCalled();
  expect(repository.saveToLibrary).toHaveBeenCalledWith('post-1');

  ui.confirm.mockResolvedValue(true);
  repository.fetchFullText.mockResolvedValue({ message: null, status: 'blocked' });
  await save(post);
  expect(ui.notice).toHaveBeenCalledWith('desktop.feed.fullText.blocked');
  expect(repository.saveToLibrary).toHaveBeenCalledTimes(2);
});

it('saves the summary elsewhere with a pointer to the fetching computer, and asks nothing for a full post', async () => {
  await save({ ...post, fetchedHere: false });
  expect(ui.confirm).not.toHaveBeenCalled();
  expect(ui.notice).toHaveBeenLastCalledWith('desktop.feed.fullText.savedSummary', 'success', expect.objectContaining({ label: 'desktop.feed.openInLibrary' }));

  await save({ ...post, contentKind: 'full' });
  expect(ui.confirm).not.toHaveBeenCalled();
  expect(ui.notice).toHaveBeenLastCalledWith('desktop.feed.savedNotice', 'success', expect.objectContaining({ label: 'desktop.feed.openInLibrary' }));
});

it('stays in Feed when the post is already in the library and opens it only from the notice', async () => {
  repository.saveToLibrary.mockResolvedValue({ nodeId: 'readwise-node', status: 'already_in_library' });
  const onOpenNode = vi.fn();
  await save({ ...post, contentKind: 'full' }, onOpenNode);
  expect(onOpenNode).not.toHaveBeenCalled();
  expect(ui.notice).toHaveBeenLastCalledWith('desktop.feed.inLibraryNotice', 'info', expect.objectContaining({ label: 'desktop.feed.openInLibrary' }));
  ui.notice.mock.lastCall![2].onSelect();
  expect(onOpenNode).toHaveBeenCalledWith('readwise-node');
});
