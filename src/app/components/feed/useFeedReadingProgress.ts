import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

import type { EditorAdapter, EditorScrollMetrics } from '../../../features/editor/adapters/EditorAdapter';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';

import { setFeedPostFinished } from './feedViewMemory';

const SAVE_DELAY_MS = 800;
const KEY_SCROLL_WINDOW_MS = 300;
/** How much of the last line may still be out of view. */
const END_TOLERANCE_PX = 32;

let keyScrollUntil = 0;

/** A page turned by a Feed shortcut is reading too, although the editor never sees the key. */
export function markFeedKeyScroll() {
  keyScrollUntil = Date.now() + KEY_SCROLL_WINDOW_MS;
}

export function feedScrollRatio(metrics: { clientHeight: number; scrollHeight: number; scrollTop: number }) {
  const range = metrics.scrollHeight - metrics.clientHeight;
  return range > 0 ? Math.min(1, Math.max(0, metrics.scrollTop / range)) : 0;
}

/** The end of the post's text is in view; the empty space kept below it does not count, and a post that fits is at its end. */
export function isFeedPostEndInView(metrics: EditorScrollMetrics) {
  const textBottom = metrics.scrollHeight - Math.max(0, metrics.contentPaddingBottom ?? 0);
  return metrics.clientHeight > 0 && textBottom - (metrics.scrollTop + metrics.clientHeight) <= END_TOLERANCE_PX;
}

/** Whether the post was read to its end: noted when a scroll reaches it, and once more on leaving, as a short post never scrolls. */
function useFeedPostFinished(item: { contentKind: string; id: string }) {
  const adapterRef = useRef<EditorAdapter | null>(null);
  const shown = useRef(item);
  const check = useCallback(() => {
    const adapter = adapterRef.current;
    if (adapter && isFeedPostEndInView(adapter.getScrollMetrics())) setFeedPostFinished(shown.current.id, true);
  }, []);
  useEffect(() => {
    // The full text arrived in place of the summary: its end has not been seen yet.
    if (shown.current.id === item.id && shown.current.contentKind !== item.contentKind) setFeedPostFinished(item.id, false);
    shown.current = item;
  }, [item]);
  // A layout effect, so the reader can still be measured.
  useLayoutEffect(() => {
    window.addEventListener('pagehide', check);
    return () => {
      window.removeEventListener('pagehide', check);
      check();
    };
  }, [check]);
  return { adapterRef, check };
}

/**
 * Reopens a post where it was last read (on any device) and keeps that place as
 * the reader scrolls. Opening is recorded once per post shown. Every new editor for the
 * post (its library Topic replacing the Feed text, a changed appearance) opens at the
 * place just read rather than at the top.
 */
export function useFeedReadingProgress(
  item: { contentKind: string; id: string; scrollRatio: number | null },
  onReady?: (adapter: EditorAdapter | null) => void
) {
  const lastRatio = useRef<{ id: string; ratio: number } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemRef = useRef(item);
  itemRef.current = item;
  const { adapterRef, check } = useFeedPostFinished(item);
  /** Leaving right after a scroll must not lose the place, and a closed reader can no longer be measured. */
  const flush = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    if (lastRatio.current) {
      void getFeedRepository()?.saveProgress(lastRatio.current.id, { scrollRatio: lastRatio.current.ratio }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    void getFeedRepository()?.saveProgress(item.id, { opened: true }).catch(() => undefined);
  }, [item.id]);

  useEffect(() => () => {
    stop.current?.();
    flush();
  }, [flush]);

  return useCallback((adapter: EditorAdapter | null) => {
    onReady?.(adapter);
    adapterRef.current = adapter;
    flush();
    stop.current?.();
    stop.current = null;
    if (!adapter) return;
    const current = itemRef.current;
    const ratio = lastRatio.current?.id === current.id ? lastRatio.current.ratio : current.scrollRatio;
    if (ratio !== null) {
      requestAnimationFrame(() => {
        if (adapterRef.current !== adapter) return;
        const metrics = adapter.getScrollMetrics();
        adapter.setScrollTop(Math.round(ratio * Math.max(0, metrics.scrollHeight - metrics.clientHeight)));
      });
    }
    stop.current = adapter.onScroll((event) => {
      if (!event.userInitiated && Date.now() > keyScrollUntil) return;
      if (timer.current) clearTimeout(timer.current);
      lastRatio.current = { id: current.id, ratio: feedScrollRatio(adapter.getScrollMetrics()) };
      check();
      timer.current = setTimeout(flush, SAVE_DELAY_MS);
    });
  }, [adapterRef, check, flush, onReady]);
}
