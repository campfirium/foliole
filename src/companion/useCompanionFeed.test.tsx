// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { publishCompanionFeedReceived } from '../shared/platform/companion/runtime/companionFeedChanges';

import { resetCompanionFeedCacheForTests, useCompanionFeedItem, useCompanionFeedItems, useCompanionFeedSources } from './useCompanionFeed';

const feed = vi.hoisted(() => ({ item: vi.fn(), items: vi.fn(), sources: vi.fn() }));
vi.mock('../shared/platform/companion/runtime/companionFeed', () => ({
  loadCompanionFeedItem: feed.item, loadCompanionFeedItems: feed.items, loadCompanionFeedSources: feed.sources
}));

const settle = (ms = 0) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => {
  vi.useFakeTimers();
  resetCompanionFeedCacheForTests();
  for (const mock of Object.values(feed)) mock.mockReset().mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

it('fills an empty open list and tree once sync brings posts in, gathering the objects of one sync', async () => {
  const { result, unmount } = renderHook(() => ({
    items: useCompanionFeedItems({ filter: 'unread' }, 0), sources: useCompanionFeedSources(0)
  }));
  await settle();
  expect(result.current).toEqual({ items: [], sources: [] });
  feed.items.mockResolvedValue([{ id: 'post-1' }]);
  feed.sources.mockResolvedValue([{ id: 'source-1' }]);
  for (let index = 0; index < 200; index += 1) publishCompanionFeedReceived();
  await settle(1_000);
  expect(result.current).toEqual({ items: [{ id: 'post-1' }], sources: [{ id: 'source-1' }] });
  expect(feed.items).toHaveBeenCalledTimes(2);

  publishCompanionFeedReceived();
  unmount();
  await settle(5_000);
  expect(feed.items).toHaveBeenCalledTimes(2);
});

it('shows a slow read that sync overtakes, then reads again for what came after it', async () => {
  let answer: (value: unknown) => void = () => undefined;
  feed.items.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
  const { result } = renderHook(() => useCompanionFeedItems({ filter: 'unread' }, 0));
  publishCompanionFeedReceived();
  await settle(5_000);
  expect(feed.items).toHaveBeenCalledTimes(1);
  feed.items.mockResolvedValue([{ id: 'post-1' }, { id: 'post-2' }]);
  answer([{ id: 'post-1' }]);
  await settle();
  expect(result.current).toEqual([{ id: 'post-1' }]);
  await settle(1_000);
  expect(result.current).toEqual([{ id: 'post-1' }, { id: 'post-2' }]);
});

it('leaves the open post alone while sync runs', async () => {
  renderHook(() => useCompanionFeedItem('post-1', 0));
  await settle();
  publishCompanionFeedReceived();
  await settle(5_000);
  expect(feed.item).toHaveBeenCalledTimes(1);
});
