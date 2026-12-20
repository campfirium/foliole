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

/**
 * Keeps the active row on screen when the selection moves (J/K, arrows). It acts once per selection,
 * so reloading the same list does not undo the reader's own scrolling. Clearing the selection returns to the top.
 */
export function useFollowActiveRow(containerRef: RefObject<HTMLElement | null>, activeKey: string | null, rowCount: number) {
  const followed = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (followed.current === activeKey) return;
    if (!activeKey) {
      followed.current = null;
      if (containerRef.current) containerRef.current.scrollTop = 0;
      return;
    }
    const row = containerRef.current?.querySelector<HTMLElement>(ACTIVE_ROW_SELECTOR);
    if (!row) return;
    followed.current = activeKey;
    row.scrollIntoView?.({ block: 'nearest' });
  }, [activeKey, containerRef, rowCount]);
}
