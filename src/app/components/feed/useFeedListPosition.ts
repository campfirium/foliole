import { useCallback, useMemo, useRef, useState } from 'react';

import { FEED_LIST_PAGE_SIZE } from '../../../../lib/core/feed/feedItemQueries';
import type { FeedItemFilter, FeedItemSummary } from '../../../../lib/core/feed/feedStore';

/** The most opened posts a list keeps showing after they left its filter. */
const FEED_KEEP_OPENED_MAX = 1000;

type Pending = { after: string } | 'firstUnread' | 'firstUnreadOrLast' | null;

/** Which post is open, which posts stay listed although they left the filter, and how many posts are loaded. */
export function useFeedListPosition(initialId: string | null, moveOn: boolean) {
  // Moving on, the finished post is not shown while the first unread one is looked up.
  const [currentId, setCurrentId] = useState<string | null>(moveOn ? null : initialId);
  // Posts opened under the current scope and filter stay listed until either changes; the last one opened stays even then.
  const [keepIds, setKeepIds] = useState<string[]>(initialId ? [initialId] : []);
  const [limit, setLimit] = useState(FEED_LIST_PAGE_SIZE);
  // A post opened from outside the list may lie past the loaded pages: each read reaches at least to it.
  const [through, setThrough] = useState(moveOn ? null : initialId);
  // What to open once the next read answers: the first unread post, or the one after a post that ended the loaded pages.
  const [pending, setPending] = useState<Pending>(moveOn ? 'firstUnreadOrLast' : null);
  const lastOpenedRef = useRef(initialId);
  if (currentId) lastOpenedRef.current = currentId;
  /** A new search or order starts again from its first page. */
  const resetPages = useCallback(() => {
    setLimit(FEED_LIST_PAGE_SIZE);
    setThrough(null);
    setPending(null);
  }, []);
  /** A new scope or filter: its first page, and only the post opened last stays listed. */
  const keepLastOpened = useCallback((filter: FeedItemFilter) => {
    resetPages();
    // Only the unread list drops a post for having been opened.
    setKeepIds(filter === 'unread' && lastOpenedRef.current ? [lastOpenedRef.current] : []);
  }, [resetPages]);
  const select = useCallback((itemId: string | null) => {
    setCurrentId(itemId);
    setPending(null);
    // Bounded: each kept post is a parameter of every read, and J can walk through thousands.
    if (itemId) setKeepIds((previous) => previous.includes(itemId) ? previous : [...previous, itemId].slice(-FEED_KEEP_OPENED_MAX));
  }, []);
  const showOnly = useCallback((itemId: string) => {
    resetPages();
    setCurrentId(itemId);
    setKeepIds([itemId]);
    setThrough(itemId);
  }, [resetPages]);
  const openPending = useCallback((items: FeedItemSummary[]) => {
    setPending(null);
    if (pending === 'firstUnread' || pending === 'firstUnreadOrLast') {
      const next = items.find((item) => !item.isRead);
      if (next) select(next.id);
      else if (pending === 'firstUnreadOrLast' && lastOpenedRef.current) {
        select(lastOpenedRef.current);
        setThrough(lastOpenedRef.current);
      }
      return;
    }
    const index = items.findIndex((item) => item.id === pending?.after);
    const next = index === -1 ? undefined : items[index + 1];
    if (next) select(next.id);
  }, [pending, select]);
  return {
    currentId, keepIds, keepLastOpened, limit, onRead: pending ? openPending : null, resetPages, select, setKeepIds, setLimit, setPending, showOnly, through
  };
}

/** J/K over the loaded posts; past the last one of a full page, the next page loads and its first post opens. */
export function useFeedListStep(position: ReturnType<typeof useFeedListPosition>, items: FeedItemSummary[], loaded: boolean) {
  const { currentId, limit, select, setLimit, setPending } = position;
  // Posts kept outside the filter can fill a page too, so a full page only says there may be more.
  const hasMore = loaded && items.length >= limit;
  const loadMore = useCallback(() => {
    if (hasMore) setLimit(items.length + FEED_LIST_PAGE_SIZE);
  }, [hasMore, items.length, setLimit]);
  const currentIndex = useMemo(() => items.findIndex((item) => item.id === currentId), [currentId, items]);
  const step = useCallback((delta: 1 | -1) => {
    if (items.length === 0) return;
    if (delta === 1 && currentIndex === items.length - 1 && hasMore) {
      setPending({ after: items[currentIndex]!.id });
      loadMore();
      return;
    }
    const nextIndex = currentIndex === -1 ? (delta === 1 ? 0 : items.length - 1)
      : Math.min(items.length - 1, Math.max(0, currentIndex + delta));
    select(items[nextIndex]!.id);
  }, [currentIndex, hasMore, items, loadMore, select, setPending]);
  return { currentIndex, hasMore, loadMore, step };
}
