import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const feedApi = vi.hoisted(() => ({
  loadCompanionFeedItemProgress: vi.fn<() => Promise<number | null>>(async () => 0.4),
  saveCompanionFeedItemProgress: vi.fn(async () => true)
}));
vi.mock('../shared/platform/companion/runtime/companionFeed', () => feedApi);
vi.mock('../shared/platform/appLifecycle', () => ({
  subscribeNativeAppBackground: vi.fn(async () => () => undefined)
}));

import { useCompanionFeedProgress } from './useCompanionFeedProgress';
import { useCompanionImmersiveScrollPosition } from './useCompanionImmersiveScrollPosition';

function TestReader({ itemId }: { itemId: string }) {
  const progress = useCompanionFeedProgress(itemId);
  const { handleScroll, surfaceRef } = useCompanionImmersiveScrollPosition(
    `feed-item:${itemId}`,
    0,
    undefined,
    { onScrollMetricsChange: progress.handleScrollMetrics, restoreScrollRatio: progress.scrollRatio }
  );
  return <div data-testid="surface" onScroll={handleScroll} ref={(el) => { surfaceRef.current = el; }} />;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  feedApi.loadCompanionFeedItemProgress.mockResolvedValue(0.4);
});

afterEach(() => {
  vi.useRealTimers();
});

it('restores synced scroll ratio on open, ignores programmatic scroll, and flushes user scroll on exit', async () => {
  const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => { cb(0); return 1; });
  try {
    const view = render(<TestReader itemId="post-1" />);
    const surface = view.getByTestId('surface');
    Object.defineProperty(surface, 'scrollHeight', { configurable: true, value: 1200 });
    Object.defineProperty(surface, 'clientHeight', { configurable: true, value: 200 });

    await act(async () => { await Promise.resolve(); });
    expect(feedApi.saveCompanionFeedItemProgress).toHaveBeenCalledWith('post-1', { opened: true });
    expect(surface.scrollTop).toBe(400);

    // Programmatic scroll before user input must not overwrite the synced position.
    fireEvent.scroll(surface);
    vi.advanceTimersByTime(1000);
    expect(feedApi.saveCompanionFeedItemProgress).toHaveBeenCalledTimes(1);

    // After user interaction, scrolling saves the new ratio and flushes on unmount.
    fireEvent.touchStart(document);
    surface.scrollTop = 750;
    fireEvent.scroll(surface);
    view.unmount();
    expect(feedApi.saveCompanionFeedItemProgress).toHaveBeenLastCalledWith('post-1', { scrollRatio: 0.75 });
  } finally {
    raf.mockRestore();
  }
});
