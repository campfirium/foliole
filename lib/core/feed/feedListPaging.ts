import { FEED_LIST_PAGE_SIZE, FEED_LIST_READ_MAX } from './feedItemQueries.js';

/**
 * The pages of a Feed list held at once: from which post (null: the top of the list), and how many posts. Desktop and
 * phones page the same way, so a list of any length is walked without holding more than FEED_LIST_READ_MAX posts.
 */
export type FeedListPage = { from: string | null; size: number };
export const FEED_FIRST_PAGE: FeedListPage = { from: null, size: FEED_LIST_PAGE_SIZE };

/** Whether a further page may follow: a full read. Posts kept outside the filter can fill it too, so it is only "may". */
export function feedListHasMore(page: FeedListPage, items: readonly { id: string }[] | undefined) {
  return items !== undefined && items.length >= page.size;
}

/** One more page at the end; once the most are held, the first page is let go. Null when nothing changes. */
export function feedPageWithNext(page: FeedListPage, items: readonly { id: string }[]): FeedListPage | null {
  if (page.size + FEED_LIST_PAGE_SIZE <= FEED_LIST_READ_MAX) return { ...page, size: page.size + FEED_LIST_PAGE_SIZE };
  const start = items[FEED_LIST_PAGE_SIZE];
  return start ? { from: start.id, size: page.size } : null;
}

/** The page just before the held ones read back in, `earlier` being those posts; past the most, the last page is let go. */
export function feedPageWithPrevious(page: FeedListPage, earlier: readonly { id: string }[]): FeedListPage {
  const from = earlier.length < FEED_LIST_PAGE_SIZE ? null : earlier[0]!.id;
  return { from, size: Math.min(page.size + earlier.length, FEED_LIST_READ_MAX) };
}
