import { useEffect, useRef, type RefObject } from 'react';

import { releaseMovedCompanionPageLine, restoreCompanionPageLine } from './companionHeldPageLine';
import { companionPageViewport, findCompanionCutLine } from './companionPagedLines';

const SETTLE_MS = 150;

/** Restored positions and jumps can stop inside a line; start the page at that line instead. */
function alignTopLine(surface: HTMLElement) {
  if (surface.scrollTop <= 0 || surface.scrollTop >= surface.scrollHeight - surface.clientHeight - 1) return;
  const page = companionPageViewport(surface);
  const line = findCompanionCutLine(surface, page.top);
  if (line && line.bottom - line.top < page.height) surface.scrollTop -= page.top - line.top;
}

function coverEdges(surface: HTMLElement, top: HTMLElement, bottom: HTMLElement) {
  const page = companionPageViewport(surface);
  const scrolls = page.height > 0 && surface.scrollHeight > surface.clientHeight + 1;
  top.hidden = bottom.hidden = !scrolls;
  if (!scrolls) return;
  const fits = (line: { top: number; bottom: number } | null) => line && line.bottom - line.top < page.height ? line : null;
  const above = surface.scrollTop > 0 ? fits(findCompanionCutLine(surface, page.top)) : null;
  const below = fits(findCompanionCutLine(surface, page.bottom));
  const place = (mask: HTMLElement, from: number, to: number) => Object.assign(mask.style, {
    left: `${page.rect.left}px`, width: `${page.rect.width}px`, top: `${from}px`, height: `${Math.max(0, to - from)}px`
  });
  place(top, page.rect.top, above ? above.bottom : page.top);
  place(bottom, below ? below.top : page.bottom, page.rect.bottom);
}

/** T915-2: paged reading never shows part of a line at either page edge. */
export function CompanionPageEdgeMasks(props: { surfaceRef: RefObject<HTMLElement | null>; enabled: boolean }) {
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const { enabled, surfaceRef } = props;
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!enabled || !surface) return;
    let frame: number | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined;
    const cover = () => {
      frame = null;
      if (top.current && bottom.current) coverEdges(surface, top.current, bottom.current);
    };
    const schedule = () => {
      if (frame === null) frame = requestAnimationFrame(cover);
      clearTimeout(settle);
      settle = setTimeout(() => { restoreCompanionPageLine(surface); alignTopLine(surface); cover(); }, SETTLE_MS);
    };
    const resized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      // Before the frame is painted, so an e-ink screen never draws the page twice.
      restoreCompanionPageLine(surface);
      schedule();
    });
    resized?.observe(surface);
    Array.from(surface.children).forEach(child => resized?.observe(child));
    const scrolled = () => { releaseMovedCompanionPageLine(surface); schedule(); };
    surface.addEventListener('scroll', scrolled);
    schedule();
    return () => {
      if (frame !== null) cancelAnimationFrame(frame);
      clearTimeout(settle);
      resized?.disconnect();
      surface.removeEventListener('scroll', scrolled);
    };
  }, [enabled, surfaceRef]);
  if (!enabled) return null;
  return <>{[top, bottom].map((ref, index) => <div aria-hidden="true" className="companion-page-edge-mask"
    data-companion-page-mask={index ? 'bottom' : 'top'} hidden key={index} ref={ref} />)}</>;
}
