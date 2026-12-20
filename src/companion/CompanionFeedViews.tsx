import { FEED_FIRST_PAGE, type FeedListPage } from '../../lib/core/feed/feedListPaging';
import type { FeedItemFilter } from '../../lib/core/feed/feedStore';

export type CompanionFeedScope = { groupName?: string; sourceId?: string; title: string };
/**
 * The list's filter, search and the pages loaded so far outlive a visit to one of its posts; the post just read stays listed.
 */
export type CompanionFeedListState = { filter: FeedItemFilter; keepId: string | null; page: FeedListPage; query: string; searchOpen: boolean };
export const INITIAL_FEED_LIST: CompanionFeedListState = { filter: 'unread', keepId: null, page: FEED_FIRST_PAGE, query: '', searchOpen: false };

export const companionFeedRowClassName = 'flex min-h-16 w-full min-w-0 items-center gap-2.5 border-b border-companion-divider bg-transparent py-3 text-left '
  + 'focus:outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-companion-accent';
