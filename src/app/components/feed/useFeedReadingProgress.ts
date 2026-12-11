import { useCallback, useEffect, useRef } from 'react';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

const SAVE_DELAY_MS = 800;
const KEY_SCROLL_WINDOW_MS = 300;

let keyScrollUntil = 0;

/** A page turned by a Feed shortcut is reading too, although the editor never sees the key. */
export function markFeedKeyScroll() {
  keyScrollUntil = Date.now() + KEY_SCROLL_WINDOW_MS;
}

export function feedScrollRatio(metrics: { clientHeight: number; scrollHeight: number; scrollTop: number }) {
  const range = metrics.scrollHeight - metrics.clientHeight;
  return range > 0 ? Math.min(1, Math.max(0, metrics.scrollTop / range)) : 0;
}

/**
 * Reopens a post where it was last read (on any device) and keeps that place as
 * the reader scrolls. Opening is recorded once per post shown. `source` names the text
 * shown (the Feed text or the library Topic): when it changes for the same post, the
 * new text opens at the place just read rather than at the top.
 */
export function useFeedReadingProgress(
  item: { id: string; scrollRatio: number | null },
  onReady?: (adapter: EditorAdapter | null) => void,
  source = 'feed'
) {
  const restoredKey = useRef<string | null>(null);
  const lastRatio = useRef<{ id: string; ratio: number } | null>(null);
  const sourceRef = useRef(source);
  sourceRef.current = source;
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
    const key = `${current.id}\n${sourceRef.current}`;
    const ratio = lastRatio.current?.id === current.id ? lastRatio.current.ratio : current.scrollRatio;
    if (restoredKey.current !== key && ratio !== null) {
      requestAnimationFrame(() => {
        const metrics = adapter.getScrollMetrics();
        adapter.setScrollTop(Math.round(ratio * Math.max(0, metrics.scrollHeight - metrics.clientHeight)));
      });
    }
    restoredKey.current = key;
    stop.current = adapter.onScroll((event) => {
      if (!event.userInitiated && Date.now() > keyScrollUntil) return;
      if (timer.current) clearTimeout(timer.current);
      const itemId = itemRef.current.id;
      lastRatio.current = { id: itemId, ratio: feedScrollRatio(adapter.getScrollMetrics()) };
      timer.current = setTimeout(() => {
        timer.current = null;
        const scrollRatio = feedScrollRatio(adapter.getScrollMetrics());
        void getFeedRepository()?.saveProgress(itemId, { scrollRatio }).catch(() => undefined);
      }, SAVE_DELAY_MS);
    });
  }, [onReady]);
}
