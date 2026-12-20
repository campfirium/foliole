import { useCallback, useMemo, useRef, useState } from 'react';

import { FEED_LIST_MAX, FEED_LIST_PAGE_SIZE } from '../../../../lib/core/feed/feedItemQueries';
import type { FeedItemFilter, FeedItemSummary } from '../../../../lib/core/feed/feedStore';

type Pending = { after: string } | 'firstUnread' | null;

/** Which post is open, which posts stay listed although they left the filter, and how many pages are loaded. */
export function useFeedListPosition(initialId: string | null) {
  const [currentId, setCurrentId] = useState<string | null>(initialId);
  // Posts opened under the current scope and filter stay listed until either changes; the last one opened stays even then.
  const [keepIds, setKeepIds] = useState<string[]>(initialId ? [initialId] : []);
  const [limit, setLimit] = useState(FEED_LIST_PAGE_SIZE);
  // What to open once the next read answers: the first unread post, or the one after a post that ended a page.
  const [pending, setPending] = useState<Pending>(null);
  const lastOpenedRef = useRef(currentId);
  if (currentId) lastOpenedRef.current = currentId;
  /** A new search or order starts again from the first page. */
  const resetPages = useCallback(() => {
    setLimit(FEED_LIST_PAGE_SIZE);
    setPending(null);
  }, []);
  /** A new scope or filter: first page, and only the post opened last stays listed. */
  const keepLastOpened = useCallback((filter: FeedItemFilter) => {
    resetPages();
    // Only the unread list drops a post for having been opened.
    setKeepIds(filter === 'unread' && lastOpenedRef.current ? [lastOpenedRef.current] : []);
  }, [resetPages]);
  const select = useCallback((itemId: string | null) => {
    setCurrentId(itemId);
    setPending(null);
    if (itemId) setKeepIds((previous) => previous.includes(itemId) ? previous : [...previous, itemId]);
  }, []);
  const showOnly = useCallback((itemId: string) => {
    resetPages();
    setCurrentId(itemId);
    setKeepIds([itemId]);
  }, [resetPages]);
  const openPending = useCallback((items: FeedItemSummary[]) => {
    setPending(null);
    const index = pending === 'firstUnread' ? -1 : items.findIndex((item) => item.id === pending?.after);
    const next = pending === 'firstUnread' ? items.find((item) => !item.isRead) : index === -1 ? undefined : items[index + 1];
    if (next) select(next.id);
  }, [pending, select]);
  return {
    currentId, keepIds, keepLastOpened, limit, onRead: pending ? openPending : null, resetPages, select, setKeepIds, setLimit, setPending, showOnly
  };
}

/** J/K over the loaded posts; past the last one of a full page, the next page loads and its first post opens. */
export function useFeedListStep(position: ReturnType<typeof useFeedListPosition>, items: FeedItemSummary[], loaded: boolean) {
  const { currentId, limit, select, setLimit, setPending } = position;
  // Posts kept outside the filter can fill a page too, so a full page only says there may be more.
  const hasMore = loaded && items.length >= limit && limit < FEED_LIST_MAX;
  const loadMore = useCallback(() => {
    if (hasMore) setLimit((value) => Math.min(value + FEED_LIST_PAGE_SIZE, FEED_LIST_MAX));
  }, [hasMore, setLimit]);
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
