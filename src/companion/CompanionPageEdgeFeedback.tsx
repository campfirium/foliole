import { useEffect, useRef, type RefObject } from 'react';

import { companionPageViewport } from './companionPagedLines';
import { COMPANION_PAGE_EDGE_EVENT, type CompanionPageEdge } from './companionPagedReading';
import { CompanionPageEdgeMasks } from './CompanionPageEdgeMasks';

const SHOW_MS = 800;
const GAP_PX = 4;

/** As wide as the text. A visible review bar already has a divider, which CSS lights instead of a second line. */
function place(line: HTMLElement, surface: HTMLElement, edge: CompanionPageEdge) {
  const page = companionPageViewport(surface);
  const text = surface.querySelector('[data-companion-article-document]')?.getBoundingClientRect() ?? page.rect;
  const bar = surface.querySelector('.companion-review-footer')?.getBoundingClientRect();
  line.hidden = edge === 'end' && Boolean(bar?.height);
  Object.assign(line.style, {
    left: `${text.left}px`, width: `${text.width}px`, top: `${edge === 'end' ? page.bottom + GAP_PX : page.top - GAP_PX}px`
  });
}

/**
 * T915-4: a page turn that cannot move lights the divider at the blocked edge, so it never looks like a missed
 * tap. Text and buttons stay as they are, which also keeps e-ink refreshes small, and nothing advances by itself.
 */
function CompanionPageEdgeFeedback(props: { surfaceRef: RefObject<HTMLElement | null>; enabled: boolean }) {
  const marker = useRef<HTMLDivElement>(null);
  const { enabled, surfaceRef } = props;
  useEffect(() => {
    const surface = surfaceRef.current;
    const line = marker.current;
    if (!enabled || !surface || !line) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      clearTimeout(timer);
      line.hidden = true;
      delete line.dataset.pageEdge;
    };
    const show = (event: Event) => {
      const edge = (event as CustomEvent<CompanionPageEdge>).detail;
      clearTimeout(timer);
      place(line, surface, edge);
      line.dataset.pageEdge = edge;
      timer = setTimeout(clear, SHOW_MS);
    };
    surface.addEventListener(COMPANION_PAGE_EDGE_EVENT, show);
    surface.addEventListener('scroll', clear);
    return () => {
      clear();
      surface.removeEventListener(COMPANION_PAGE_EDGE_EVENT, show);
      surface.removeEventListener('scroll', clear);
    };
  }, [enabled, surfaceRef]);
  return enabled ? <div aria-hidden="true" className="companion-page-edge" data-testid="companion-page-edge" hidden ref={marker} /> : null;
}

export function CompanionPageEdges(props: {
  surfaceRef: RefObject<HTMLElement | null>; paged: boolean; bodyStatus: string | undefined;
}) {
  // A body that is still missing or loading has no end to report.
  const hasBody = props.bodyStatus === undefined || props.bodyStatus === 'ready' || props.bodyStatus === 'empty';
  // The line lies on the masks and precedes the review bar, which CSS reaches as a later sibling.
  return <>
    <CompanionPageEdgeMasks enabled={props.paged} surfaceRef={props.surfaceRef} />
    <CompanionPageEdgeFeedback enabled={props.paged && hasBody} surfaceRef={props.surfaceRef} />
  </>;
}
