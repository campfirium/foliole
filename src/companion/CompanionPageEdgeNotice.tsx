import { useEffect, useState, type RefObject } from 'react';

import { useTranslation } from '../shared/localization/LocalizationProvider';

import { COMPANION_PAGE_EDGE_EVENT, type CompanionPageEdge } from './companionPagedReading';
import { CompanionPageEdgeMasks } from './CompanionPageEdgeMasks';

const NOTICE_MS = 1500;

/**
 * T915-4: a page turn that cannot move says so, so it never looks like a missed tap. At the end the Flow
 * actions below are emphasized in place (sibling rule in companionReadingDisplay.css); nothing new to tap
 * appears under the finger, and nothing advances by itself.
 */
function CompanionPageEdgeNotice(props: { surfaceRef: RefObject<HTMLElement | null>; enabled: boolean }) {
  const t = useTranslation();
  const [edge, setEdge] = useState<CompanionPageEdge | null>(null);
  const { enabled, surfaceRef } = props;
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!enabled || !surface) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { clearTimeout(timer); setEdge(null); };
    const show = (event: Event) => {
      clearTimeout(timer);
      setEdge((event as CustomEvent<CompanionPageEdge>).detail);
      timer = setTimeout(clear, NOTICE_MS);
    };
    surface.addEventListener(COMPANION_PAGE_EDGE_EVENT, show);
    surface.addEventListener('scroll', clear);
    return () => {
      clear();
      surface.removeEventListener(COMPANION_PAGE_EDGE_EVENT, show);
      surface.removeEventListener('scroll', clear);
    };
  }, [enabled, surfaceRef]);
  if (!enabled) return null;
  // The live region stays mounted so screen readers announce the text when it appears.
  return <div className="companion-page-edge-notice" data-page-edge={edge ?? undefined} role="status">
    {edge ? <span>{t(edge === 'end' ? 'companion.reading.pageEdge.end' : 'companion.reading.pageEdge.start')}</span> : null}
  </div>;
}

/** Must precede the review footer: the emphasis reaches it through a sibling selector. */
export function CompanionPageEdges(props: {
  surfaceRef: RefObject<HTMLElement | null>; paged: boolean; bodyStatus: string | undefined;
}) {
  // A body that is still missing or loading has no end to report.
  const hasBody = props.bodyStatus === undefined || props.bodyStatus === 'ready' || props.bodyStatus === 'empty';
  return <>
    <CompanionPageEdgeNotice enabled={props.paged && hasBody} surfaceRef={props.surfaceRef} />
    <CompanionPageEdgeMasks enabled={props.paged} surfaceRef={props.surfaceRef} />
  </>;
}
