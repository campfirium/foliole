import { Circle, CircleDot, MoreHorizontal, Search, X } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';

import type { FeedItemListQuery } from '../../lib/core/feed/feedItemQueries';
import { FEED_FIRST_PAGE, feedListHasMore, feedPageWithNext, feedPageWithPrevious } from '../../lib/core/feed/feedListPaging';
import type { FeedItemSummary } from '../../lib/core/feed/feedStore';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { loadCompanionFeedItems, markAllCompanionFeedItemsRead, setCompanionFeedItemsRead } from '../shared/platform/companion/runtime/companionFeed';
import { AppButton, AppEmptyState } from '../shared/ui';
import { LoadMoreSentinel, useKeepScrollAnchor } from '../shared/ui/LoadMoreSentinel';

import { FeedItemGroups } from './CompanionFeedItemGroups';
import { CompanionFeedItemRow } from './CompanionFeedItemRow';
import type { CompanionFeedListState, CompanionFeedScope } from './CompanionFeedViews';
import { CompanionMenuRow, CompanionMenuSheet } from './CompanionMenuSheet';
import { CompanionTopActionButton } from './CompanionTopActionButton';
import { useCompanionFeedItems, useCompanionFeedSources } from './useCompanionFeed';

/** One post list with its top bar actions; the caller decides which page frame they sit in. */
export function CompanionFeedItemsView(props: {
  frame(actions: ReactNode, children: ReactNode): ReactNode;
  list: CompanionFeedListState;
  onChangeList(list: CompanionFeedListState): void;
  onChanged(): void;
  /** `order` is the list as shown, which the reader walks even after posts drop out of it. */
  onOpen(itemId: string, order: string[]): void;
  revision: number;
  scope: CompanionFeedScope;
}) {
  const t = useTranslation();
  const { filter, keepId, page, query, searchOpen } = props.list;
  const { groupName, sourceId } = props.scope;
  const [notice, setNotice] = useState<{ ids: string[] } | null>(null);
  const matching = useMemo(() => ({
    filter, query: searchOpen ? query : '', ...(sourceId ? { sourceId } : {}), ...(groupName ? { groupName } : {})
  }), [filter, groupName, query, searchOpen, sourceId]);
  const kept = keepId ? { keepIds: [keepId] } : {};
  const items = useCompanionFeedItems({ ...matching, ...kept, limit: page.size, ...(page.from ? { from: page.from } : {}) }, props.revision);
  const paging = useCompanionFeedPaging(props, items, { ...matching, ...kept });
  const sources = useCompanionFeedSources(props.revision);
  const icons = useMemo(() => new Map(sources?.map((source) => [source.id, source])), [sources]);
  const change = (next: Partial<CompanionFeedListState>) => props.onChangeList({ ...props.list, keepId: null, page: FEED_FIRST_PAGE, ...next });
  const markAll = async () => {
    setNotice({ ids: await markAllCompanionFeedItemsRead(matching) });
    props.onChanged();
  };
  const undo = async () => {
    if (notice) await setCompanionFeedItemsRead(notice.ids, false);
    setNotice(null);
    props.onChanged();
  };
  const actions = <FeedListActions title={props.scope.title} filter={filter} searchOpen={searchOpen}
    canMarkAll={Boolean(items?.some((item) => !item.isRead))} onMarkAll={() => void markAll()}
    onToggleSearch={() => change({ query: '', searchOpen: !searchOpen })}
    onToggleUnread={() => change({ filter: filter === 'unread' ? 'all' : 'unread' })} />;
  return props.frame(actions, <>
    {searchOpen ? <div className="mb-2 flex items-center border-b border-companion-divider">
      <input type="search" autoFocus={query === ''} value={query} onChange={(event) => change({ query: event.target.value })}
        aria-label={t('desktop.feed.search')} placeholder={t('desktop.feed.search')} data-testid="companion-feed-search-input"
        className="min-h-11 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-companion-text-tertiary [&::-webkit-search-cancel-button]:hidden" />
      <CompanionTopActionButton icon={X} label={t('shared.close')} onClick={() => change({ query: '', searchOpen: false })} />
    </div> : null}
    {notice ? <p role="status" className="flex items-center justify-between gap-2 py-2 text-[13px] text-companion-text-secondary">
      {t('desktop.feed.markedAllRead', { count: notice.ids.length })}
      {notice.ids.length > 0 ? <AppButton variant="ghost" onClick={() => void undo()}>{t('desktop.feed.undo')}</AppButton> : null}
    </p> : null}
    {items && items.length === 0 ? <AppEmptyState className="min-h-[40vh] px-4 text-companion-text-secondary" description=""
      surface="floating" title={t('desktop.feed.empty')} /> : null}
    {page.from ? <LoadMoreSentinel edge="top" key={`top-${items?.[0]?.id}`} onVisible={() => void paging.loadBefore()} /> : null}
    <div ref={paging.listRef} className="[overflow-anchor:none]">
    <FeedItemGroups items={items ?? []} renderRow={(item) => <CompanionFeedItemRow item={item} source={icons.get(item.sourceId)} showSource={!sourceId}
      onOpen={() => props.onOpen(item.id, (items ?? []).map((entry) => entry.id))} />} />
    </div>
    {paging.hasMore ? <LoadMoreSentinel key={`end-${items?.length}-${items?.[0]?.id}`} onVisible={paging.loadMore} /> : null}
  </>);
}

/** Pages over the list like desktop: the next page as it nears its end, the one before as it nears its top. */
function useCompanionFeedPaging(
  props: { list: CompanionFeedListState; onChangeList(list: CompanionFeedListState): void },
  items: FeedItemSummary[] | undefined,
  query: FeedItemListQuery
) {
  const { page } = props.list;
  const listRef = useRef<HTMLDivElement>(null);
  useKeepScrollAnchor(listRef, items?.[0]?.id);
  const hasMore = feedListHasMore(page, items);
  const loadMore = () => {
    const next = items && hasMore ? feedPageWithNext(page, items) : null;
    if (next) props.onChangeList({ ...props.list, page: next });
  };
  const reading = useRef(false);
  const latest = useRef(props);
  latest.current = props;
  const loadBefore = async () => {
    if (!page.from || reading.current) return;
    reading.current = true;
    try {
      const earlier = await loadCompanionFeedItems({ ...query, before: page.from, limit: FEED_FIRST_PAGE.size });
      // Only if the list was not changed meanwhile.
      const now = latest.current;
      if (now.list.page === page) now.onChangeList({ ...now.list, page: feedPageWithPrevious(page, earlier) });
    } finally {
      reading.current = false;
    }
  };
  return { hasMore, listRef, loadBefore, loadMore };
}

function FeedListActions(props: {
  canMarkAll: boolean;
  filter: CompanionFeedListState['filter'];
  onMarkAll(): void;
  onToggleSearch(): void;
  onToggleUnread(): void;
  searchOpen: boolean;
  title: string;
}) {
  const t = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const unreadOnly = props.filter === 'unread';
  return <div className="flex items-center">
    <CompanionTopActionButton icon={Search} label={t('desktop.feed.search')} pressed={props.searchOpen} onClick={props.onToggleSearch} />
    <CompanionTopActionButton icon={unreadOnly ? CircleDot : Circle} label={t('desktop.feed.showUnreadOnly')}
      pressed={unreadOnly} onClick={props.onToggleUnread} />
    <CompanionTopActionButton icon={MoreHorizontal} label={t('companion.browse.more')} onClick={() => setMenuOpen(true)} />
    <CompanionMenuSheet title={props.title} open={menuOpen} onOpenChange={setMenuOpen}>
      <CompanionMenuRow label={t('desktop.feed.markAllRead')} disabled={!props.canMarkAll}
        onSelect={() => { setMenuOpen(false); props.onMarkAll(); }} />
    </CompanionMenuSheet>
  </div>;
}
