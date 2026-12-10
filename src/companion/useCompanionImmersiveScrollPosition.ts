import { useCallback, useEffect, useRef, type UIEvent as ReactUIEvent } from 'react';

const READER_INPUT_EVENTS = ['pointerdown', 'touchstart', 'wheel', 'keydown'] as const;

export interface CompanionScrollMetrics {
  clientHeight: number;
  scrollHeight: number;
  scrollTop: number;
}

export interface CompanionImmersiveScrollOptions {
  onScrollMetricsChange?: ((metrics: CompanionScrollMetrics) => void) | undefined;
  restoreScrollRatio?: number | null | undefined;
}

export function useCompanionImmersiveScrollPosition(
  nodeId: string,
  restoreScrollTop: number,
  onScrollTopChange?: (scrollTop: number) => void,
  options?: CompanionImmersiveScrollOptions
) {
  const surfaceRef = useRef<HTMLElement | null>(null);
  const readerOwnedNodeId = useRef<string | null>(null);
  const onScrollMetricsChange = options?.onScrollMetricsChange;
  const restoreScrollRatio = options?.restoreScrollRatio;

  // A saved position can reach an open article after a snapshot refresh. Apply it until the reader
  // acts; afterwards a refresh carries an older position and must not move the article.
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!surface || readerOwnedNodeId.current === nodeId) return;
    if (restoreScrollRatio != null) {
      const frame = requestAnimationFrame(() => {
        if (readerOwnedNodeId.current === nodeId) return;
        const range = Math.max(0, surface.scrollHeight - surface.clientHeight);
        surface.scrollTop = Math.round(Math.min(1, Math.max(0, restoreScrollRatio)) * range);
      });
      return () => cancelAnimationFrame(frame);
    }
    surface.scrollTop = Math.max(0, restoreScrollTop);
  }, [nodeId, restoreScrollRatio, restoreScrollTop]);

  useEffect(() => {
    const takeOver = () => { readerOwnedNodeId.current = nodeId; };
    for (const type of READER_INPUT_EVENTS) document.addEventListener(type, takeOver, { capture: true, passive: true });
    return () => {
      for (const type of READER_INPUT_EVENTS) document.removeEventListener(type, takeOver, { capture: true });
    };
  }, [nodeId]);

  const handleScroll = useCallback((event: ReactUIEvent<HTMLElement>) => {
    const target = event.currentTarget;
    onScrollTopChange?.(target.scrollTop);
    if (onScrollMetricsChange && readerOwnedNodeId.current === nodeId) {
      onScrollMetricsChange({ clientHeight: target.clientHeight, scrollHeight: target.scrollHeight, scrollTop: target.scrollTop });
    }
  }, [nodeId, onScrollMetricsChange, onScrollTopChange]);

  return { handleScroll, surfaceRef };
}
