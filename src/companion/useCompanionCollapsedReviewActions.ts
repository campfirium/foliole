import { useEffect, useRef, useState, type RefObject } from 'react';

import { isFlowArticleEndVisible } from './CompanionBottomReviewBar';
import { useCompanionReadingDisplay } from './companionReadingDisplay';

// Pages one and two start below 1.5 viewports and page three beyond it, whatever the lines add up to.
const COLLAPSE_FROM_VIEWPORTS = 1.5;
const RESTORE_BELOW_VIEWPORTS = 1.4;

/**
 * T915-1: from the third screen of a long Flow article the review actions give their band to the text.
 * They return with the reading toolbar, near the start, and once the article's end has been reached.
 */
export function useCompanionCollapsedReviewActions(surfaceRef: RefObject<HTMLElement | null>, args: {
  enabled: boolean; chromeVisible: boolean; nodeId: string;
  /** False where the "always show review actions" setting does not apply, such as the Feed reader. */
  pinnable?: boolean;
}) {
  const { alwaysShowReviewActions } = useCompanionReadingDisplay();
  const enabled = args.enabled && !(args.pinnable !== false && alwaysShowReviewActions);
  const [position, setPosition] = useState({ deep: false, atEnd: false, ended: false });
  const collapsed = enabled && position.deep && !position.atEnd && !position.ended && !args.chromeVisible;
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  // Collapsing grows the surface, so screens are counted with the height it has while the actions show.
  const screenHeight = useRef(0);
  useEffect(() => {
    const surface = surfaceRef.current;
    if (!enabled || !surface) return;
    // A restored position can meet a half laid out article whose end looks visible. Only a reader's own
    // input may keep the actions for the rest of the article.
    // Flow's page turn edges lie outside the surface, so input is read from the document.
    let moved = false;
    const markMoved = () => { moved = true; };
    const measure = () => {
      if (!collapsedRef.current) screenHeight.current = surface.clientHeight;
      const screen = screenHeight.current;
      if (!screen) return;
      setPosition(previous => {
        const from = previous.deep ? RESTORE_BELOW_VIEWPORTS : COLLAPSE_FROM_VIEWPORTS;
        const deep = surface.scrollTop >= screen * from;
        const article = surface.querySelector<HTMLElement>('[data-companion-article-document]');
        // Judged by the same height either way, or showing the actions would hide the end and fold them again.
        const atEnd = deep && isFlowArticleEndVisible(article, args.nodeId, screen);
        const ended = previous.ended || moved && atEnd;
        return deep === previous.deep && atEnd === previous.atEnd && ended === previous.ended
          ? previous : { deep, atEnd, ended };
      });
    };
    const inputs = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    inputs.forEach(type => document.addEventListener(type, markMoved, { capture: true, passive: true }));
    surface.addEventListener('scroll', measure);
    const article = surface.querySelector<HTMLElement>('[data-companion-article-document]');
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (article) resize?.observe(article);
    measure();
    return () => {
      inputs.forEach(type => document.removeEventListener(type, markMoved, { capture: true }));
      surface.removeEventListener('scroll', measure);
      resize?.disconnect();
    };
  }, [args.nodeId, enabled, surfaceRef]);
  return collapsed;
}
