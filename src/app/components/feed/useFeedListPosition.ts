import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { FEED_FIRST_PAGE, feedListHasMore, type FeedListPage, feedPageWithNext, feedPageWithPrevious } from '../../../../lib/core/feed/feedListPaging';
import type { FeedItemFilter, FeedItemSummary } from '../../../../lib/core/feed/feedStore';

type Pending = { after: string } | { before: string } | 'firstUnread' | null;

/** Which post is open, which posts stay listed although they left the filter, and which pages are held. */
export function useFeedListPosition(initialId: string | null) {
  const [currentId, setCurrentId] = useState<string | null>(initialId);
  // Posts opened under the current scope and filter stay listed until either changes; the last one opened stays even then.
  const [keepIds, setKeepIds] = useState<string[]>(initialId ? [initialId] : []);
  const [page, setPage] = useState<FeedListPage>(FEED_FIRST_PAGE);
  // What to open once the next read answers: the first unread post, or the one beyond a post that ended the pages held.
  const [pending, setPending] = useState<Pending>(null);
  const lastOpenedRef = useRef(currentId);
  if (currentId) lastOpenedRef.current = currentId;
  /** A new search or order starts again from the top. */
  const resetPages = useCallback(() => {
    setPage(FEED_FIRST_PAGE);
    setPending(null);
  }, []);
  /** A new scope or filter: the top, and only the post opened last stays listed. */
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
    if (pending === 'firstUnread') {
      const next = items.find((item) => !item.isRead);
      if (next) select(next.id);
      return;
    }
    const anchor = pending && ('after' in pending ? pending.after : pending.before);
    const index = items.findIndex((item) => item.id === anchor);
    const next = index === -1 ? undefined : items[index + (pending && 'after' in pending ? 1 : -1)];
    if (next) select(next.id);
  }, [pending, select]);
  return {
    currentId, keepIds, keepLastOpened, onRead: pending ? openPending : null, page, resetPages, select, setKeepIds, setPage, setPending, showOnly
  };
}

/**
 * Pages over a list of any length: nearing the end loads the next page, nearing the top reads back the one before, and
 * at most FEED_LIST_READ_MAX posts are held, the farthest page let go. J/K past either end go on into the next page.
 */
export function useFeedListStep(
  position: ReturnType<typeof useFeedListPosition>,
  items: FeedItemSummary[],
  loaded: boolean,
  readBefore: (postId: string, count: number) => Promise<FeedItemSummary[]>
) {
  const { currentId, page, select, setPage, setPending } = position;
  const hasMore = loaded && feedListHasMore(page, items);
  const hasBefore = page.from !== null;
  const loadMore = useCallback(() => {
    const next = hasMore ? feedPageWithNext(page, items) : null;
    if (next) setPage(next);
  }, [hasMore, items, page, setPage]);
  const readingBefore = useRef(false);
  /** `openBefore`: the post whose predecessor opens once the page lands, set only then so no earlier read takes it. */
  const loadBefore = useCallback(async (openBefore?: string) => {
    if (!page.from || readingBefore.current) return;
    readingBefore.current = true;
    try {
      const earlier = await readBefore(page.from, FEED_FIRST_PAGE.size);
      if (openBefore) setPending({ before: openBefore });
      setPage(feedPageWithPrevious(page, earlier));
    } finally {
      readingBefore.current = false;
    }
  }, [page, readBefore, setPage, setPending]);
  // The post the pages started from is gone: start again from the top.
  useEffect(() => {
    if (loaded && page.from && items.length === 0) setPage(FEED_FIRST_PAGE);
  }, [items.length, loaded, page.from, setPage]);
  const currentIndex = useMemo(() => items.findIndex((item) => item.id === currentId), [currentId, items]);
  const step = useCallback((delta: 1 | -1) => {
    if (items.length === 0) return;
    if (delta === 1 && currentIndex === items.length - 1 && hasMore) {
      setPending({ after: items[currentIndex]!.id });
      loadMore();
      return;
    }
    if (delta === -1 && currentIndex === 0 && hasBefore) {
      void loadBefore(items[0]!.id);
      return;
    }
    const nextIndex = currentIndex === -1 ? (delta === 1 ? 0 : items.length - 1)
      : Math.min(items.length - 1, Math.max(0, currentIndex + delta));
    select(items[nextIndex]!.id);
  }, [currentIndex, hasBefore, hasMore, items, loadBefore, loadMore, select, setPending]);
  return { currentIndex, hasBefore, hasMore, loadBefore, loadMore, step };
}
