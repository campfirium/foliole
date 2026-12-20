import { useCallback, useEffect, useRef, useState } from 'react';

import type { FeedListPage } from '../../../../lib/core/feed/feedListPaging';
import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedItemFilter, FeedItemSummary, FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { DEFAULT_FEED_VIEW_MEMORY, loadFeedViewMemory, saveFeedViewMemory } from './feedViewMemory';
import { getFeedSessionQuery, setFeedSessionQuery } from './feedViewSession';
import { clearFeedRequestedPost, notifyFeedDataChanged, useFeedDataRevision, useFeedRequestedPost } from './feedViewStore';
import { useFeedListPosition, useFeedListStep } from './useFeedListPosition';

/** Reads a local Feed list on mount and whenever Feed data changes; `loaded` flips once the first read settles. */
function useFeedList<T>(read: () => Promise<T[]> | undefined) {
  const revision = useFeedDataRevision();
  const [state, setState] = useState<{ items: T[]; loaded: boolean }>({ items: [], loaded: false });
  useEffect(() => {
    let active = true;
    const pending = read();
    if (!pending) {
      setState((current) => current.loaded ? current : { ...current, loaded: true });
      return;
    }
    void pending.then((next) => {
      if (active) setState({ items: next, loaded: true });
    }).catch(() => {
      if (active) setState((current) => current.loaded ? current : { ...current, loaded: true });
    });
    return () => {
      active = false;
    };
  }, [revision]);
  return state;
}

/** Subscriptions, reloaded whenever Feed data changes. */
export function useFeedSubscriptionsState() {
  return useFeedList<FeedSubscription>(() => getFeedRepository()?.listSubscriptions());
}

export function useFeedSubscriptions() {
  return useFeedSubscriptionsState().items;
}

/** Subscriptions other computers fetch, reloaded whenever Feed data changes. */
export function useFeedRemoteSourcesState() {
  return useFeedList<FeedRemoteSource>(() => getFeedRepository()?.listRemoteSources());
}

export function useFeedRemoteSources() {
  return useFeedRemoteSourcesState().items;
}

function scopeArgs({ groupName, query, sourceId }: { groupName: string | null; query: string; sourceId: string | null }) {
  return { ...(query.trim() ? { query } : {}), ...(sourceId ? { sourceId } : {}), ...(groupName ? { groupName } : {}) };
}

function useFeedItemsRead({ filter, groupName, keepIds, onRead, order, page, query, sourceId }: {
  filter: FeedItemFilter;
  groupName: string | null;
  keepIds: string[];
  /** Sees the first answer to a changed query; null when nothing waits for it. */
  onRead: ((items: FeedItemSummary[]) => void) | null;
  order: 'asc' | 'desc';
  page: FeedListPage;
  query: string;
  sourceId: string | null;
}) {
  const revision = useFeedDataRevision();
  const [fetchedItems, setItems] = useState<FeedItemSummary[]>([]);
  const [itemsLoaded, setItemsLoaded] = useState(false);
  useEffect(() => {
    let active = true;
    const repository = getFeedRepository();
    if (!repository) {
      setItemsLoaded(true);
      return;
    }
    void repository.listItems({ filter, keepIds, limit: page.size, order, ...(page.from ? { from: page.from } : {}), ...scopeArgs({ groupName, query, sourceId }) })
      .then((next) => {
        if (!active) return;
        setItems(next);
        setItemsLoaded(true);
        onRead?.(next);
      }).catch(() => {
        if (active) setItemsLoaded(true);
      });
    return () => {
      active = false;
    };
  }, [filter, groupName, keepIds, onRead, order, page, query, revision, sourceId]);
  /** The posts just before one of them, to read a page back in above the held ones. */
  const readBefore = useCallback(async (postId: string, count: number) => await getFeedRepository()?.listItems({
    before: postId, filter, keepIds, limit: count, order, ...scopeArgs({ groupName, query, sourceId })
  }) ?? [], [filter, groupName, keepIds, order, query, sourceId]);
  return { fetchedItems, itemsLoaded, readBefore };
}

function useRequestedFeedPost(
  remember: boolean,
  apply: (itemId: string, sourceId: string | null) => void
) {
  const requestedPost = useFeedRequestedPost();
  useEffect(() => {
    if (!remember || !requestedPost) return;
    apply(requestedPost.itemId, requestedPost.sourceId);
    clearFeedRequestedPost(requestedPost.seq);
  }, [apply, remember, requestedPost]);
}

/** With `remember`, keeps what reopening Feed starts from. */
function useRememberFeedView(remember: boolean, view: {
  currentId: string | null; filter: FeedItemFilter; groupName: string | null; query: string; sortDirection: 'asc' | 'desc'; sourceId: string | null;
}) {
  const { currentId, filter, groupName, query, sortDirection, sourceId } = view;
  useEffect(() => {
    if (remember) saveFeedViewMemory({ currentId, filter, groupName, sortDirection, sourceId });
  }, [currentId, filter, groupName, remember, sortDirection, sourceId]);
  useEffect(() => {
    if (remember) setFeedSessionQuery(query);
  }, [query, remember]);
}

function useFeedItemList(remember: boolean) {
  const [initial] = useState(() => remember ? loadFeedViewMemory() : DEFAULT_FEED_VIEW_MEMORY);
  const [sourceId, setSourceIdState] = useState<string | null>(initial.sourceId);
  const [groupName, setGroupNameState] = useState<string | null>(initial.groupName);
  const [filter, setFilterState] = useState<FeedItemFilter>(initial.filter);
  const [query, setQueryState] = useState(() => remember ? getFeedSessionQuery() : '');
  // The direction goes into the query, so oldest first starts from the oldest post of the scope, and J/K walk it as shown.
  const [sortDirection, setSortDirectionState] = useState<'asc' | 'desc'>(initial.sortDirection);
  const position = useFeedListPosition(initial.currentId);
  const { currentId, keepIds, keepLastOpened, onRead, page, resetPages, select, setKeepIds, setPending, showOnly } = position;
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const openRequestedPost = useCallback((itemId: string, nextSourceId: string | null) => {
    setSourceIdState(nextSourceId);
    setGroupNameState(null);
    setQueryState('');
    showOnly(itemId);
  }, [showOnly]);
  useRequestedFeedPost(remember, openRequestedPost);
  const { fetchedItems: items, itemsLoaded, readBefore } = useFeedItemsRead({
    filter, groupName, keepIds, onRead, order: sortDirection, page, query, sourceId
  });
  const { currentIndex, hasBefore, hasMore, loadBefore, loadMore, step } = useFeedListStep(position, items, itemsLoaded, readBefore);
  const setQuery = useCallback((next: string) => {
    setQueryState(next);
    resetPages();
  }, [resetPages]);
  const setSortDirection = useCallback((next: 'asc' | 'desc') => {
    setSortDirectionState(next);
    resetPages();
  }, [resetPages]);

  useRememberFeedView(remember, { currentId, filter, groupName, query, sortDirection, sourceId });

  const setSourceId = useCallback((next: string | null) => {
    setSourceIdState(next);
    setGroupNameState(null);
    keepLastOpened(filterRef.current);
  }, [keepLastOpened]);
  const setGroupName = useCallback((next: string | null) => {
    setGroupNameState(next);
    setSourceIdState(null);
    keepLastOpened(filterRef.current);
  }, [keepLastOpened]);
  /** Leaves the open post for every feed's list, landing on its first unread post; without one the open post stays. */
  const openAllFeeds = useCallback(() => {
    setSourceId(null);
    setPending('firstUnread');
  }, [setPending, setSourceId]);
  /** Leaves the open post for another feed or folder: the reader clears and J opens its first post. */
  const showScope = useCallback((scope: { groupName: string } | { sourceId: string | null }) => {
    select(null);
    if ('groupName' in scope) setGroupName(scope.groupName);
    else setSourceId(scope.sourceId);
  }, [select, setGroupName, setSourceId]);
  const setFilter = useCallback((next: FeedItemFilter) => {
    setFilterState(next);
    keepLastOpened(next);
  }, [keepLastOpened]);

  return {
    currentId, currentIndex, filter, groupName, hasBefore, hasMore, keepIds, items, itemsLoaded, loadBefore, loadMore, openAllFeeds, query, select, setFilter, setGroupName, setKeepIds, setQuery, setSortDirection, setSourceId,
    showScope, sortDirection, sourceId, step
  };
}

type FeedItemListState = ReturnType<typeof useFeedItemList>;

function useFeedListActions(list: FeedItemListState, t: Translate) {
  const { currentId, filter, groupName, query, setKeepIds, sortDirection, sourceId } = list;
  const announceRead = useCallback((changed: string[]) => {
    if (changed.length === 0) return;
    setKeepIds((previous) => [...new Set([...previous, ...changed])]);
    notifyFeedDataChanged();
    showAppRuntimeNotice(t('desktop.feed.markedAllRead', { count: changed.length }), 'info', {
      label: t('desktop.feed.undo'),
      onSelect: () => {
        void getFeedRepository()?.setRead(changed, false).then(() => notifyFeedDataChanged());
      }
    });
  }, [setKeepIds, t]);
  const markAllRead = useCallback(async () => {
    const repository = getFeedRepository();
    if (!repository) return;
    announceRead(await repository.markAllRead({ filter, ...scopeArgs({ groupName, query, sourceId }) }));
  }, [announceRead, filter, groupName, query, sourceId]);
  /** Marks the posts listed after the open one as read; without an open post in the list there is no "below". */
  const markBelowRead = useCallback(async () => {
    const repository = getFeedRepository();
    if (!repository || !currentId) return;
    // Below reaches past the pages held, to the end of the list.
    announceRead(await repository.markAllRead({ after: currentId, filter, order: sortDirection, ...scopeArgs({ groupName, query, sourceId }) }));
  }, [announceRead, currentId, filter, groupName, query, sortDirection, sourceId]);
  return { markAllRead, markBelowRead };
}

function useFeedTasks(t: Translate) {
  const [busy, setBusy] = useState(false);
  const runTask = useCallback(async (task: () => Promise<string>) => {
    setBusy(true);
    try {
      showAppRuntimeNotice(await task(), 'success');
      notifyFeedDataChanged();
      return true;
    } catch (error) {
      showAppRuntimeNotice(t('desktop.feed.failed', { message: errorMessage(error) }));
      return false;
    } finally {
      setBusy(false);
    }
  }, [t]);
  const refresh = useCallback(() => runTask(async () => {
    const results = await getFeedRepository()!.refreshAll();
    const count = results.reduce((total, result) => total + result.inserted, 0);
    const failed = results.filter((result) => result.error).length;
    return failed > 0 ? t('desktop.feed.refreshedWithFailures', { count, failed }) : t('desktop.feed.refreshed', { count });
  }), [runTask, t]);
  return { busy, refresh };
}

/**
 * Posts, filters and list navigation of the Feed view.
 * With `remember`, the scope, filter, order and open post survive closing Feed and restarting the app.
 */
export function useFeedViewModel(t: Translate, { remember = false }: { remember?: boolean } = {}) {
  const { items: subscriptions, loaded: subscriptionsLoaded } = useFeedSubscriptionsState();
  const { items: remoteSources, loaded: remoteSourcesLoaded } = useFeedRemoteSourcesState();
  const list = useFeedItemList(remember);
  const actions = useFeedListActions(list, t);
  const tasks = useFeedTasks(t);
  return {
    currentId: list.currentId, filter: list.filter, groupName: list.groupName, items: list.items, hasBefore: list.hasBefore, hasMore: list.hasMore, itemsLoaded: list.itemsLoaded, loadBefore: list.loadBefore, loadMore: list.loadMore, openAllFeeds: list.openAllFeeds, query: list.query, select: list.select,
    setFilter: list.setFilter, setGroupName: list.setGroupName, setQuery: list.setQuery, setSourceId: list.setSourceId, showScope: list.showScope,
    setSortDirection: list.setSortDirection, sortDirection: list.sortDirection, sourceId: list.sourceId, step: list.step,
    ...actions, ...tasks, remoteSources, subscriptions,
    /** False until the first local read of subscriptions has settled, so an empty list is not shown before it is known to be empty. */
    subscriptionsLoaded: subscriptionsLoaded && remoteSourcesLoaded
  };
}
