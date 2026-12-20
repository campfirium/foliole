import { Circle, CircleDot, MoreHorizontal, Search, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';

import { FEED_LIST_MAX, FEED_LIST_PAGE_SIZE } from '../../lib/core/feed/feedItemQueries';
import { useTranslation } from '../shared/localization/LocalizationProvider';
import { markAllCompanionFeedItemsRead, setCompanionFeedItemsRead } from '../shared/platform/companion/runtime/companionFeed';
import { AppButton, AppEmptyState } from '../shared/ui';
import { LoadMoreSentinel } from '../shared/ui/LoadMoreSentinel';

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
  const { filter, keepId, limit, query, searchOpen } = props.list;
  const { groupName, sourceId } = props.scope;
  const [notice, setNotice] = useState<{ ids: string[] } | null>(null);
  const matching = useMemo(() => ({
    filter, query: searchOpen ? query : '', ...(sourceId ? { sourceId } : {}), ...(groupName ? { groupName } : {})
  }), [filter, groupName, query, searchOpen, sourceId]);
  const items = useCompanionFeedItems({ ...matching, limit, ...(keepId ? { keepIds: [keepId] } : {}) }, props.revision);
  // A full page only says there may be more; the next one loads as the list nears its end.
  const hasMore = items !== undefined && items.length >= limit && limit < FEED_LIST_MAX;
  const loadMore = () => props.onChangeList({ ...props.list, limit: Math.min(limit + FEED_LIST_PAGE_SIZE, FEED_LIST_MAX) });
  const sources = useCompanionFeedSources(props.revision);
  const icons = useMemo(() => new Map(sources?.map((source) => [source.id, source])), [sources]);
  const change = (next: Partial<CompanionFeedListState>) => props.onChangeList({ ...props.list, keepId: null, limit: FEED_LIST_PAGE_SIZE, ...next });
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
    <FeedItemGroups items={items ?? []} renderRow={(item) => <CompanionFeedItemRow item={item} source={icons.get(item.sourceId)} showSource={!sourceId}
      onOpen={() => props.onOpen(item.id, (items ?? []).map((entry) => entry.id))} />} />
    {hasMore ? <LoadMoreSentinel onVisible={loadMore} /> : null}
    {items && items.length >= FEED_LIST_MAX
      ? <p role="status" className="py-4 text-center text-[13px] text-companion-text-secondary">{t('desktop.feed.listCapped', { count: FEED_LIST_MAX })}</p> : null}
  </>);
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
