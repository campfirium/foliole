import type { MouseEvent, PointerEvent } from 'react';

import { holdCompanionPageLine } from './companionHeldPageLine';
import { companionPageViewport, findCompanionCutLine } from './companionPagedLines';
import { loadCompanionPageTapLayout, loadCompanionReadingMode } from './companionReadingMode';
import { isCompanionArticleInteractiveTarget } from './companionSelectionToolbarDom';

export type CompanionPageEdge = 'start' | 'end';
export const COMPANION_PAGE_EDGE_EVENT = 'companion-page-edge';

export function isPagedReadingInteraction(target: EventTarget | null) {
  return isCompanionArticleInteractiveTarget(target) || (target instanceof Element && Boolean(target.closest(
    '[role="dialog"], .cm-md-highlight, .cm-md-highlight-overlap, .cm-md-cloze, .cm-md-anchor-overlap'
  )));
}

export function turnCompanionReadingPage(surface: HTMLElement, direction: number) {
  const page = companionPageViewport(surface);
  if (page.height <= 0) return;
  // Forward starts at the first line not fully shown; backward at the first line that fits a page above.
  const edge = direction > 0 ? page.bottom : page.top - page.height;
  const line = findCompanionCutLine(surface, edge);
  // A block taller than the page cannot be kept whole, so it pages by the viewport.
  const aligned = line && line.bottom - line.top < page.height ? (direction > 0 ? line.top : line.bottom) : edge;
  const limit = Math.max(0, surface.scrollHeight - surface.clientHeight);
  const from = surface.scrollTop;
  surface.scrollTop = Math.min(limit, Math.max(0, from + aligned - page.top));
  // Scroll positions can be fractional, so less than a pixel counts as not having moved.
  if (Math.abs(surface.scrollTop - from) >= 1) {
    holdCompanionPageLine(surface);
    return;
  }
  surface.dispatchEvent(new CustomEvent<CompanionPageEdge>(COMPANION_PAGE_EDGE_EVENT, { detail: direction > 0 ? 'end' : 'start' }));
}

/** Direction of a tap on a side region; `yRatio` is its height within the reading screen. */
export function companionSideTapDirection(side: -1 | 1, yRatio: number) {
  if (loadCompanionPageTapLayout() === 'sides') return side;
  return yRatio < 1 / 3 ? -1 : 1;
}

export function handleCompanionPagedTap(event: MouseEvent<HTMLElement> | PointerEvent<HTMLElement>) {
  if (loadCompanionReadingMode() !== 'paged' || event.detail === 0 && event.type === 'click') return false;
  const bounds = event.currentTarget.getBoundingClientRect();
  if (!bounds.width) return false;
  const x = (event.clientX - bounds.left) / bounds.width;
  if (x >= 0.2 && x <= 0.8) return false;
  const y = (event.clientY - bounds.top) / bounds.height;
  turnCompanionReadingPage(event.currentTarget, companionSideTapDirection(x < 0.2 ? -1 : 1, y));
  return true;
}
