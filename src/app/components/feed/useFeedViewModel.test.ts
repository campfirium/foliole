import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';

import { closeFeedView, openFeedPost } from './feedViewStore';
import { useFeedViewModel } from './useFeedViewModel';

const listItems = vi.fn<(args: Record<string, unknown>) => Promise<never[]>>(async () => []);
const setRead = vi.fn(async () => []);

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({
  getFeedRepository: () => ({
    listItems,
    listRemoteSources: async () => [],
    listSubscriptions: async () => [],
    setRead
  })
}));

const t = ((key: string) => key) as Parameters<typeof useFeedViewModel>[0];

beforeEach(() => {
  window.localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.feedViewState);
  listItems.mockClear();
  setRead.mockClear();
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
  await waitFor(() => expect(listItems).toHaveBeenCalledWith(expect.objectContaining({ keepIds: ['item-9'], sourceId: 'source-1' })));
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

  act(() => {
    hook.result.current.setQuery('old-query');
    openFeedPost({ itemId: 'post-202', sourceId: 'source-b' });
  });
  await waitFor(() => expect(hook.result.current.currentId).toBe('post-202'));
  expect(hook.result.current.sourceId).toBe('source-b');
  expect(hook.result.current.query).toBe('');
  hook.unmount();
  closeFeedView();
});

it('marks only the unread posts listed after the open one as read', async () => {
  const posts = [{ id: 'above', isRead: false }, { id: 'open', isRead: true }, { id: 'seen', isRead: true }, { id: 'below', isRead: false }];
  listItems.mockImplementation(async () => posts as never[]);
  const hook = renderHook(() => useFeedViewModel(t));
  await waitFor(() => expect(hook.result.current.items).toHaveLength(4));
  await act(() => hook.result.current.markBelowRead());
  expect(setRead).not.toHaveBeenCalled();
  act(() => hook.result.current.select('open'));
  await act(() => hook.result.current.markBelowRead());
  expect(setRead).toHaveBeenCalledExactlyOnceWith(['below'], true);
  hook.unmount();
  listItems.mockImplementation(async () => []);
});
