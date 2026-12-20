import { type RefObject, useEffect, useRef } from 'react';

/** How far before the end of a list the next page starts loading. */
const LOAD_AHEAD_PX = 800;

/**
 * Sits after the last row of a paged list and asks for the next page as it nears the viewport, so the
 * list just keeps going when scrolled. `rootRef` is the scroll container; without one, the viewport.
 */
export function LoadMoreSentinel({ onVisible, rootRef }: { onVisible: () => void; rootRef?: RefObject<HTMLElement | null> }) {
  const ref = useRef<HTMLDivElement>(null);
  const onVisibleRef = useRef(onVisible);
  onVisibleRef.current = onVisible;
  useEffect(() => {
    const target = ref.current;
    if (!target || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) onVisibleRef.current();
    }, { root: rootRef?.current ?? null, rootMargin: `0px 0px ${LOAD_AHEAD_PX}px 0px` });
    observer.observe(target);
    return () => observer.disconnect();
  }, [rootRef]);
  return <div aria-hidden="true" className="h-px w-full" data-testid="load-more-sentinel" ref={ref} />;
}
