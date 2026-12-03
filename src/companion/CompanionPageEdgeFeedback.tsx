import { useEffect, useRef, type RefObject } from 'react';

import { COMPANION_PAGE_EDGE_EVENT, type CompanionPageEdge } from './companionPagedReading';
import { CompanionPageEdgeMasks } from './CompanionPageEdgeMasks';

const EMPHASIS_MS = 1500;
const BOUNCE_MS = 260;
const BOUNCE_PX = 16;

/** Only the scrolling content moves; toolbars and review actions are fixed and stay put. */
function bounce(surface: HTMLElement, edge: CompanionPageEdge) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const offset = edge === 'end' ? -BOUNCE_PX : BOUNCE_PX;
  for (const child of Array.from(surface.children)) {
    if (!(child instanceof HTMLElement) || typeof child.animate !== 'function') continue;
    if (['fixed', 'absolute'].includes(getComputedStyle(child).position)) continue;
    child.animate([{ transform: 'none' }, { transform: `translateY(${offset}px)`, offset: 0.35 }, { transform: 'none' }],
      { duration: BOUNCE_MS, easing: 'ease-out' });
  }
}

/**
 * T915-4: a page turn that cannot move bounces, so it never looks like a missed tap. At the end the actions
 * already on screen are emphasized (sibling rules in companionReadingDisplay.css); nothing advances by itself.
 */
function CompanionPageEdgeFeedback(props: { surfaceRef: RefObject<HTMLElement | null>; enabled: boolean }) {
  const marker = useRef<HTMLDivElement>(null);
  const { enabled, surfaceRef } = props;
  useEffect(() => {
    const surface = surfaceRef.current;
    const mark = marker.current;
    if (!enabled || !surface || !mark) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(timer);
      delete mark.dataset.pageEdge;
      mark.style.top = '0px';
    };
    const show = (event: Event) => {
      clear();
      const edge = (event as CustomEvent<CompanionPageEdge>).detail;
      // Content moved up would shorten the scroll range and drag the position along; the marker holds the range.
      mark.style.top = `${Math.max(0, surface.scrollHeight - 1)}px`;
      mark.dataset.pageEdge = edge;
      bounce(surface, edge);
      timer = setTimeout(clear, EMPHASIS_MS);
    };
    surface.addEventListener(COMPANION_PAGE_EDGE_EVENT, show);
    surface.addEventListener('scroll', clear);
    return () => {
      clear();
      surface.removeEventListener(COMPANION_PAGE_EDGE_EVENT, show);
      surface.removeEventListener('scroll', clear);
    };
  }, [enabled, surfaceRef]);
  return enabled ? <div aria-hidden="true" className="companion-page-edge" data-testid="companion-page-edge" ref={marker} /> : null;
}

/** Must precede the review footer: the emphasis reaches it through a sibling selector. */
export function CompanionPageEdges(props: {
  surfaceRef: RefObject<HTMLElement | null>; paged: boolean; bodyStatus: string | undefined;
}) {
  // A body that is still missing or loading has no end to report.
  const hasBody = props.bodyStatus === undefined || props.bodyStatus === 'ready' || props.bodyStatus === 'empty';
  return <>
    <CompanionPageEdgeFeedback enabled={props.paged && hasBody} surfaceRef={props.surfaceRef} />
    <CompanionPageEdgeMasks enabled={props.paged} surfaceRef={props.surfaceRef} />
  </>;
}
