import { useCallback, useEffect, useRef } from 'react';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

const SAVE_DELAY_MS = 800;

export function feedScrollRatio(metrics: { clientHeight: number; scrollHeight: number; scrollTop: number }) {
  const range = metrics.scrollHeight - metrics.clientHeight;
  return range > 0 ? Math.min(1, Math.max(0, metrics.scrollTop / range)) : 0;
}

/**
 * Reopens a post where it was last read (on any device) and keeps that place as
 * the reader scrolls. Opening is recorded once per post shown.
 */
export function useFeedReadingProgress(item: { id: string; scrollRatio: number | null }, onReady?: (adapter: EditorAdapter | null) => void) {
  const restoredId = useRef<string | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemRef = useRef(item);
  itemRef.current = item;

  useEffect(() => {
    void getFeedRepository()?.saveProgress(item.id, { opened: true }).catch(() => undefined);
  }, [item.id]);

  useEffect(() => () => {
    stop.current?.();
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return useCallback((adapter: EditorAdapter | null) => {
    onReady?.(adapter);
    stop.current?.();
    stop.current = null;
    if (!adapter) return;
    const current = itemRef.current;
    if (restoredId.current !== current.id && current.scrollRatio !== null) {
      const ratio = current.scrollRatio;
      requestAnimationFrame(() => {
        const metrics = adapter.getScrollMetrics();
        adapter.setScrollTop(Math.round(ratio * Math.max(0, metrics.scrollHeight - metrics.clientHeight)));
      });
    }
    restoredId.current = current.id;
    stop.current = adapter.onScroll((event) => {
      if (!event.userInitiated) return;
      if (timer.current) clearTimeout(timer.current);
      const itemId = itemRef.current.id;
      timer.current = setTimeout(() => {
        timer.current = null;
        const scrollRatio = feedScrollRatio(adapter.getScrollMetrics());
        void getFeedRepository()?.saveProgress(itemId, { scrollRatio }).catch(() => undefined);
      }, SAVE_DELAY_MS);
    });
  }, [onReady]);
}
