import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

/** How far before an end of a list the next page starts loading. */
const LOAD_AHEAD_PX = 800;

/**
 * Sits at one end of a paged list and asks for the page beyond it as that end nears the viewport, so the list just
 * keeps going when scrolled either way. `rootRef` is the scroll container; without one, the viewport. Give it a `key`
 * that changes with the list, so it asks again while that end is still in view after a page lands.
 */
export function LoadMoreSentinel({ edge = 'bottom', onVisible, rootRef }: {
  edge?: 'bottom' | 'top';
  onVisible: () => void;
  rootRef?: RefObject<HTMLElement | null>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;
  useEffect(() => {
    const target = ref.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onVisibleRef.current();
    }, { root: rootRef?.current ?? null, rootMargin: edge === 'top' ? `${LOAD_AHEAD_PX}px 0px 0px 0px` : `0px 0px ${LOAD_AHEAD_PX}px 0px` });
    observer.observe(target);
    return () => observer.disconnect();
  }, [edge, rootRef]);
  return <div aria-hidden="true" className="h-px w-full" data-testid={`load-more-sentinel-${edge}`} ref={ref} />;
}

function scrollParent(element: HTMLElement): HTMLElement {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

function readAnchor(container: HTMLElement | null) {
  if (!container) return null;
  const scroller = scrollParent(container);
  const viewTop = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
  for (const row of container.querySelectorAll<HTMLElement>('[data-scroll-anchor]')) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom > viewTop) return { id: row.dataset.scrollAnchor!, top: rect.top };
  }
  return null;
}

/**
 * Keeps the row at the top of the view in place when rows above it come or go (a page read back in above, or let go),
 * on every platform, Safari included. Rows carry `data-scroll-anchor`; the list should set `overflow-anchor: none`.
 */
export function useKeepScrollAnchor(containerRef: RefObject<HTMLElement | null>, firstKey: string | undefined) {
  const lastKey = useRef(firstKey);
  const saved = useRef<{ id: string; top: number } | null>(null);
  if (lastKey.current !== firstKey) {
    // Still rendering: the rows on screen are the old ones.
    lastKey.current = firstKey;
    saved.current = readAnchor(containerRef.current);
  }
  useLayoutEffect(() => {
    const anchor = saved.current;
    saved.current = null;
    const container = containerRef.current;
    if (!anchor || !container) return;
    const row = [...container.querySelectorAll<HTMLElement>('[data-scroll-anchor]')].find((entry) => entry.dataset.scrollAnchor === anchor.id);
    if (row) scrollParent(container).scrollTop += row.getBoundingClientRect().top - anchor.top;
  });
}
