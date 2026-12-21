import { type RefObject, useLayoutEffect, useRef } from 'react';

/**
 * Feed view state that only needs to outlive leaving Feed for the library, not an app restart:
 * the list search and which tree groups are folded. Scope, filter, order and post persist in feedViewMemory.
 */
let collapsedGroups: ReadonlySet<string> = new Set();
let query = '';

const ACTIVE_ROW_SELECTOR = '[data-active="true"], [aria-selected="true"]';

export function getFeedSessionCollapsedGroups() {
  return collapsedGroups;
}

export function setFeedSessionCollapsedGroups(next: ReadonlySet<string>) {
  collapsedGroups = next;
}

export function getFeedSessionQuery() {
  return query;
}

export function setFeedSessionQuery(next: string) {
  query = next;
}

/** Feed is rebuilt each time it opens; bring the row that was active back into view once it is drawn. */
export function useRevealActiveRowOnOpen(containerRef: RefObject<HTMLElement | null>, activeKey: string | null, rowCount: number) {
  const revealed = useRef(false);
  useLayoutEffect(() => {
    if (revealed.current || !activeKey || rowCount === 0) return;
    const row = containerRef.current?.querySelector<HTMLElement>(ACTIVE_ROW_SELECTOR);
    if (!row) return;
    revealed.current = true;
    row.scrollIntoView?.({ block: 'center' });
  }, [activeKey, containerRef, rowCount]);
}

/** A list drawn in part mounts its active row some frames after its rows arrive; how long to wait for it. */
const FOLLOW_ROW_FRAMES = 120;
/** On attaching to its scroll box that list puts the position back to the start; how long to watch for it. */
const FOLLOW_HELD_FRAMES = 30;

/**
 * Keeps the active row on screen when the selection moves (J/K, arrows). It acts once per selection,
 * so reloading the same list does not undo the reader's own scrolling. Clearing the selection returns to the top.
 */
export function useFollowActiveRow(containerRef: RefObject<HTMLElement | null>, activeKey: string | null, rowCount: number) {
  const followed = useRef<string | null>(null);
  // Not tied to the effect below: the list may grow while the row just followed is still being held.
  const frame = useRef(0);
  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), []);
  useLayoutEffect(() => {
    if (followed.current === activeKey) return;
    cancelAnimationFrame(frame.current);
    if (!activeKey) {
      followed.current = null;
      if (containerRef.current) containerRef.current.scrollTop = 0;
      return;
    }
    let frames = 0;
    let shownAt = 0;
    const next = (run: () => void, limit: number) => {
      if ((frames += 1) < limit) frame.current = requestAnimationFrame(run);
    };
    const reveal = () => {
      const row = containerRef.current?.querySelector<HTMLElement>(ACTIVE_ROW_SELECTOR);
      row?.scrollIntoView?.({ block: 'nearest' });
      return Boolean(row);
    };
    const hold = () => {
      if (shownAt > 0 && containerRef.current?.scrollTop === 0) reveal();
      next(hold, FOLLOW_HELD_FRAMES);
    };
    const follow = () => {
      if (!reveal()) return next(follow, FOLLOW_ROW_FRAMES);
      followed.current = activeKey;
      shownAt = containerRef.current?.scrollTop ?? 0;
      frames = 0;
      next(hold, FOLLOW_HELD_FRAMES);
    };
    follow();
  }, [activeKey, containerRef, rowCount]);
}
