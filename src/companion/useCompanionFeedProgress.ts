import { useCallback, useEffect, useRef, useState } from 'react';

import { computeFeedScrollRatio } from '../../lib/core/feed/feedItemProgress';
import { subscribeNativeAppBackground } from '../shared/platform/appLifecycle';
import { loadCompanionFeedItemProgress, saveCompanionFeedItemProgress } from '../shared/platform/companion/runtime/companionFeed';

import type { CompanionScrollMetrics } from './useCompanionImmersiveScrollPosition';

const SAVE_DELAY_MS = 800;

function useFeedProgressLifecycleFlush(flush: () => Promise<void>) {
  useEffect(() => {
    const onPageHide = () => { void flush().catch(() => undefined); };
    const onVisibility = () => { if (document.visibilityState === 'hidden') onPageHide(); };
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flush]);

  useEffect(() => {
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    void subscribeNativeAppBackground(() => { void flush().catch(() => undefined); }).then((cleanup) => {
      if (disposed) cleanup();
      else unsubscribe = cleanup;
    }).catch(() => undefined);
    return () => { disposed = true; unsubscribe?.(); };
  }, [flush]);
}

/**
 * Restores where a Feed post was last read on any device and writes scrolling
 * progress back to `feed_item_progress` so desktop and other phones pick it up.
 */
export function useCompanionFeedProgress(itemId: string) {
  const [loaded, setLoaded] = useState<{ itemId: string; ratio: number | null } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ itemId: string; scrollRatio: number } | null>(null);
  const inFlight = useRef<Promise<unknown>>(Promise.resolve());

  const flush = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    const next = pending.current;
    pending.current = null;
    if (next) {
      inFlight.current = saveCompanionFeedItemProgress(next.itemId, { scrollRatio: next.scrollRatio });
      void inFlight.current.catch(() => undefined);
    }
    return inFlight.current.then(() => undefined);
  }, []);

  useFeedProgressLifecycleFlush(flush);

  useEffect(() => {
    let active = true;
    void saveCompanionFeedItemProgress(itemId, { opened: true }).catch(() => undefined);
    void loadCompanionFeedItemProgress(itemId).then((ratio) => {
      if (active) setLoaded({ itemId, ratio });
    }).catch(() => undefined);
    return () => {
      active = false;
      void flush().catch(() => undefined);
    };
  }, [flush, itemId]);

  const handleScrollMetrics = useCallback((metrics: CompanionScrollMetrics) => {
    if (timer.current !== null) clearTimeout(timer.current);
    pending.current = { itemId, scrollRatio: computeFeedScrollRatio(metrics) };
    timer.current = setTimeout(() => { void flush().catch(() => undefined); }, SAVE_DELAY_MS);
  }, [flush, itemId]);

  return {
    flush,
    handleScrollMetrics,
    scrollRatio: loaded?.itemId === itemId ? loaded.ratio : null
  };
}
