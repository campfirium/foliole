import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { APP_SETTINGS_STORAGE_KEYS } from '../../../shared/config/appSettings';

import { setFeedSessionQuery } from './feedViewSession';
import { closeFeedView, openFeedManagement, openFeedPost, openFeedView, previewFeedView } from './feedViewStore';
import { useFeedReadingProgress } from './useFeedReadingProgress';
import { useFeedViewModel } from './useFeedViewModel';

const listItems = vi.fn<(args: Record<string, unknown>) => Promise<never[]>>();
const saveProgress = vi.fn<(itemId: string, input: Record<string, unknown>) => Promise<void>>(async () => undefined);

vi.mock('../../../shared/platform/desktop/feedRepository', () => ({
  getFeedRepository: () => ({ listItems, listRemoteSources: async () => [], listSubscriptions: async () => [], saveProgress })
}));

const t = ((key: string) => key) as Parameters<typeof useFeedViewModel>[0];
const openPost = { id: 'open', isRead: true };
const fresh = { id: 'fresh', isRead: false };
/** 1000px of text above 300px of empty space, seen through a 400px reader. */
const LONG = { clientHeight: 400, contentPaddingBottom: 300, scrollHeight: 1300, scrollTop: 0 };

beforeEach(() => {
  window.localStorage.removeItem(APP_SETTINGS_STORAGE_KEYS.feedViewState);
  setFeedSessionQuery('');
  saveProgress.mockClear();
  listItems.mockReset().mockImplementation(async () => [openPost, fresh] as never[]);
});

afterEach(() => closeFeedView());

/** One visit to Feed: opens a post of one feed, scrolls it as given, and goes back to the library. */
function readAndLeave(metrics: typeof LONG, scrolls: number[] = [], contentKinds = ['full']) {
  act(() => openFeedView());
  const model = renderHook(() => useFeedViewModel(t, { remember: true }));
  act(() => model.result.current.setSourceId('source-1'));
  act(() => model.result.current.select('open'));
  let scrolled: (event: { userInitiated: boolean }) => void = () => undefined;
  const current = { ...metrics };
  const adapter = {
    getScrollMetrics: () => current,
    onScroll: (listener: typeof scrolled) => { scrolled = listener; return () => undefined; },
    setScrollTop: () => undefined
  } as unknown as EditorAdapter;
  const reader = renderHook(({ contentKind }) => useFeedReadingProgress({ contentKind, id: 'open', scrollRatio: null }), {
    initialProps: { contentKind: contentKinds[0]! }
  });
  act(() => reader.result.current(adapter));
  for (const scrollTop of scrolls) {
    current.scrollTop = scrollTop;
    act(() => scrolled({ userInitiated: true }));
  }
  for (const contentKind of contentKinds.slice(1)) {
    current.scrollHeight = 5000;
    reader.rerender({ contentKind });
  }
  act(() => closeFeedView());
  reader.unmount();
  model.unmount();
}

function enter(open: () => void) {
  act(open);
  listItems.mockClear();
  return renderHook(() => useFeedViewModel(t, { remember: true }));
}

it('returns to a post not read to its end, at the place just reached', async () => {
  readAndLeave(LONG, [300]);
  expect(saveProgress).toHaveBeenCalledWith('open', { scrollRatio: 300 / 900 });
  const again = enter(openFeedView);
  await waitFor(() => expect(again.result.current.items).toHaveLength(2));
  expect(again.result.current.currentId).toBe('open');
  expect(again.result.current.sourceId).toBe('source-1');
});

it.each([
  ['its last line is in view above the empty space', LONG, [590]],
  ['the reader scrolled back up after the end', LONG, [600, 100]],
  ['it fits without scrolling', { ...LONG, scrollHeight: 600 }, []]
])('moves on to the first unread post of every feed after a post read to its end: %s', async (_name, metrics, scrolls) => {
  readAndLeave(metrics, scrolls);
  const again = enter(openFeedView);
  // The finished post does not flash up first, and stays listed.
  expect(again.result.current.currentId).toBeNull();
  await waitFor(() => expect(again.result.current.currentId).toBe('fresh'));
  expect(again.result.current.sourceId).toBeNull();
  expect(listItems.mock.calls[0]![0]).toMatchObject({ keepIds: ['open'] });
});

it('stays on the finished post when nothing is unread', async () => {
  readAndLeave(LONG, [600]);
  listItems.mockImplementation(async () => [openPost] as never[]);
  const again = enter(openFeedView);
  await waitFor(() => expect(again.result.current.currentId).toBe('open'));
});

it('returns to a post whose full text replaced the summary read to its end', () => {
  readAndLeave(LONG, [600], ['summary', 'full']);
  expect(enter(openFeedView).result.current.currentId).toBe('open');
});

it.each([
  ['the management page', () => openFeedManagement(), 'open'],
  ['a color preview', () => previewFeedView(true), 'open'],
  ['a search result', () => { openFeedPost({ itemId: 'found', sourceId: null }); }, 'found']
])('does not open an unread post when Feed is opened for %s', async (_name, open, expected) => {
  readAndLeave(LONG, [600]);
  const again = enter(open);
  await waitFor(() => expect(again.result.current.items).toHaveLength(2));
  expect(again.result.current.currentId).toBe(expected);
});

it('puts every new editor of the open post at the place it was read to', async () => {
  const reader = renderHook(() => useFeedReadingProgress({ contentKind: 'full', id: 'open', scrollRatio: 0.5 }));
  const editor = () => ({ getScrollMetrics: () => LONG, onScroll: () => () => undefined, setScrollTop: vi.fn() });
  const [first, second] = [editor(), editor()];
  // The editor is rebuilt while the post opens.
  reader.result.current(first as unknown as EditorAdapter);
  reader.result.current(null);
  reader.result.current(second as unknown as EditorAdapter);
  await waitFor(() => expect(second.setScrollTop).toHaveBeenCalledExactlyOnceWith(450));
  expect(first.setScrollTop).not.toHaveBeenCalled();
});
