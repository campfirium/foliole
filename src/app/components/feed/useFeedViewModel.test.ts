import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';

import { closeFeedView, notifyFeedDataChanged, openFeedPost } from './feedViewStore';
import { useFeedViewModel } from './useFeedViewModel';

const listItems = vi.fn<(args: Record<string, unknown>) => Promise<never[]>>(async () => []);
const setRead = vi.fn(async () => []);
const markAllRead = vi.fn<(query: Record<string, unknown>) => Promise<string[]>>(async () => ['below']);

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({
  getFeedRepository: () => ({
    listItems,
    listRemoteSources: async () => [],
    listSubscriptions: async () => [],
    markAllRead,
    setRead
  })
}));

const t = ((key: string) => key) as Parameters<typeof useFeedViewModel>[0];

beforeEach(() => {
  window.localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.feedViewState);
  listItems.mockClear();
  setRead.mockClear();
  markAllRead.mockClear();
});

it('reopens Feed on the scope, filter, order and post it was left on', async () => {
  const first = renderHook(() => useFeedViewModel(t, { remember: true }));
  expect(first.result.current.filter).toBe('unread');
  act(() => first.result.current.setFilter('all'));
  act(() => first.result.current.setSourceId('source-1'));
  act(() => first.result.current.setSortDirection('asc'));
  act(() => first.result.current.select('item-9'));
  first.unmount();

  listItems.mockClear();
  const second = renderHook(() => useFeedViewModel(t, { remember: true }));
  expect(second.result.current.filter).toBe('all');
  expect(second.result.current.sourceId).toBe('source-1');
  expect(second.result.current.sortDirection).toBe('asc');
  expect(second.result.current.currentId).toBe('item-9');
  // The reopened post stays listed even if it was read since.
  // Every post is in the all-posts list anyway, so none is sent along as kept.
  await waitFor(() => expect(listItems).toHaveBeenCalledWith(expect.objectContaining({ keepIds: [], sourceId: 'source-1' })));
});

it('reopens a view left on the retired ignored filter on all posts', () => {
  window.localStorage.setItem(APP_SETTINGS_STORAGE_KEYS.feedViewState, JSON.stringify({ filter: 'ignored' }));
  const hook = renderHook(() => useFeedViewModel(t, { remember: true }));
  expect(hook.result.current.filter).toBe('all');
});

it('leaves the remembered view alone when a surface does not remember', () => {
  const remembered = renderHook(() => useFeedViewModel(t, { remember: true }));
  act(() => remembered.result.current.setFilter('saved'));
  remembered.unmount();

  const other = renderHook(() => useFeedViewModel(t));
  expect(other.result.current.filter).toBe('unread');
  act(() => other.result.current.setFilter('all'));
  other.unmount();

  const again = renderHook(() => useFeedViewModel(t, { remember: true }));
  expect(again.result.current.filter).toBe('saved');
});

it('keeps the list search when Feed is left for the library and opened again', () => {
  const first = renderHook(() => useFeedViewModel(t, { remember: true }));
  act(() => first.result.current.setQuery('rust'));
  first.unmount();

  const second = renderHook(() => useFeedViewModel(t, { remember: true }));
  expect(second.result.current.query).toBe('rust');
  act(() => second.result.current.setQuery(''));
  second.unmount();
});

it('jumps directly to a post requested via openFeedPost both on mount and while open', async () => {
  act(() => {
    openFeedPost({ itemId: 'post-101', sourceId: 'source-a' });
  });
  const hook = renderHook(() => useFeedViewModel(t, { remember: true }));
  await waitFor(() => expect(hook.result.current.currentId).toBe('post-101'));
  expect(hook.result.current.sourceId).toBe('source-a');
  expect(hook.result.current.query).toBe('');
  // The list is read as far as that post, however far down it lies.
  await waitFor(() => expect(listItems).toHaveBeenLastCalledWith(expect.objectContaining({ through: 'post-101' })));

  act(() => {
    hook.result.current.setQuery('old-query');
    openFeedPost({ itemId: 'post-202', sourceId: 'source-b' });
  });
  await waitFor(() => expect(hook.result.current.currentId).toBe('post-202'));
  expect(hook.result.current.sourceId).toBe('source-b');
  expect(hook.result.current.query).toBe('');
  // Browsing on keeps that reach; another scope starts from its first page again.
  act(() => hook.result.current.select('post-1'));
  await waitFor(() => expect(listItems).toHaveBeenLastCalledWith(expect.objectContaining({ through: 'post-202' })));
  act(() => hook.result.current.setSourceId('source-c'));
  expect(listItems.mock.calls.at(-1)![0]).not.toHaveProperty('through');
  hook.unmount();
  closeFeedView();
});

it('marks the posts below the open one as read, also past the pages held', async () => {
  listItems.mockImplementation(async () => [{ id: 'above', isRead: false }, { id: 'open', isRead: true }] as never[]);
  const hook = renderHook(() => useFeedViewModel(t));
  await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
  await act(() => hook.result.current.markBelowRead());
  expect(markAllRead).not.toHaveBeenCalled();
  act(() => hook.result.current.select('open'));
  await act(() => hook.result.current.markBelowRead());
  expect(markAllRead).toHaveBeenCalledExactlyOnceWith({ after: 'open', filter: 'unread', order: 'desc' });
  hook.unmount();
  listItems.mockImplementation(async () => []);
});

it('goes to every feed on its first unread post and keeps the post left half read listed', async () => {
  const posts = [{ id: 'half-read', isRead: true }, { id: 'fresh', isRead: false }, { id: 'later', isRead: false }];
  listItems.mockImplementation(async () => posts as never[]);
  const hook = renderHook(() => useFeedViewModel(t));
  act(() => hook.result.current.setSourceId('source-1'));
  act(() => hook.result.current.select('half-read'));
  listItems.mockClear();
  act(() => hook.result.current.openAllFeeds());
  await waitFor(() => expect(hook.result.current.currentId).toBe('fresh'));
  expect(hook.result.current.sourceId).toBeNull();
  expect(listItems.mock.calls[0]![0]).toEqual({ filter: 'unread', keepIds: ['half-read'], limit: 500, order: 'desc' });
  expect(listItems.mock.calls.at(-1)![0]).toMatchObject({ keepIds: ['half-read', 'fresh'] });
  hook.unmount();
  listItems.mockImplementation(async () => []);
});

it('keeps the open post when every feed is read, and opens nothing on a later refresh', async () => {
  listItems.mockImplementation(async () => [{ id: 'open', isRead: true }] as never[]);
  const hook = renderHook(() => useFeedViewModel(t));
  act(() => hook.result.current.select('open'));
  await act(async () => hook.result.current.openAllFeeds());
  listItems.mockImplementation(async () => [{ id: 'new', isRead: false }, { id: 'open', isRead: true }] as never[]);
  await act(async () => notifyFeedDataChanged());
  await waitFor(() => expect(hook.result.current.items).toHaveLength(2));
  expect(hook.result.current.currentId).toBe('open');
  hook.unmount();
  listItems.mockImplementation(async () => []);
});

it('remembers the last opened post across several feeds passed without opening one', async () => {
  const hook = renderHook(() => useFeedViewModel(t));
  act(() => hook.result.current.select('half-read'));
  act(() => { hook.result.current.select(null); hook.result.current.setSourceId('source-1'); });
  act(() => { hook.result.current.select(null); hook.result.current.setGroupName('News'); });
  expect(hook.result.current.currentId).toBeNull();
  expect(listItems).toHaveBeenLastCalledWith(expect.objectContaining({ groupName: 'News', keepIds: ['half-read'] }));
  act(() => hook.result.current.setFilter('saved'));
  expect(listItems).toHaveBeenLastCalledWith(expect.objectContaining({ filter: 'saved', keepIds: [] }));
  hook.unmount();
});

it('walks a list of any length page by page, keeping what it loaded, and starts a new scope from its first page', async () => {
  const all = Array.from({ length: 1600 }, (_, index) => ({ id: `post-${index}`, isRead: false }));
  listItems.mockImplementation(async (args) => all.slice(0, Number(args.limit ?? 500)) as never[]);
  const hook = renderHook(() => useFeedViewModel(t));
  const stepFrom = async (id: string, delta: 1 | -1, expected: string) => {
    act(() => hook.result.current.select(id));
    act(() => hook.result.current.step(delta));
    await waitFor(() => expect(hook.result.current.currentId).toBe(expected));
  };
  await waitFor(() => expect(hook.result.current.hasMore).toBe(true));
  await stepFrom('post-499', 1, 'post-500');
  await stepFrom('post-999', 1, 'post-1000');
  await stepFrom('post-1499', 1, 'post-1500');
  expect(hook.result.current.items).toHaveLength(1600);
  expect(hook.result.current.items[0]!.id).toBe('post-0');
  expect(hook.result.current.hasMore).toBe(false);
  await stepFrom('post-3', -1, 'post-2');
  act(() => hook.result.current.setSourceId('source-1'));
  expect(listItems).toHaveBeenLastCalledWith(expect.objectContaining({ limit: 500, sourceId: 'source-1' }));
  hook.unmount();
  listItems.mockImplementation(async () => []);
});
