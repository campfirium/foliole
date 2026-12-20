import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { FeedRemoteSource } from '../../../../lib/core/feed/feedRemoteSources';
import type { FeedItemFilter, FeedItemSummary, FeedSubscription } from '../../../../lib/core/feed/feedStore';
import type { Translate } from '../../../shared/localization/LocalizationProvider';
import { getFeedRepository } from '../../../shared/platform/desktop/feedRepository';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';

import { errorMessage } from './feedArticleActions';
import { DEFAULT_FEED_VIEW_MEMORY, loadFeedViewMemory, saveFeedViewMemory } from './feedViewMemory';
import { getFeedSessionQuery, setFeedSessionQuery } from './feedViewSession';
import { clearFeedRequestedPost, notifyFeedDataChanged, useFeedDataRevision, useFeedRequestedPost } from './feedViewStore';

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

function useFeedItemsRead({ filter, groupName, keepIds, onRead, order, query, sourceId }: {
  filter: FeedItemFilter;
  groupName: string | null;
  keepIds: string[];
  /** Sees the first answer to a changed query; null when nothing waits for it. */
  onRead: ((items: FeedItemSummary[]) => void) | null;
  order: 'asc' | 'desc';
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
    void repository.listItems({ filter, keepIds, order, ...scopeArgs({ groupName, query, sourceId }) })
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
  }, [filter, groupName, keepIds, onRead, order, query, revision, sourceId]);
  return { fetchedItems, itemsLoaded };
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

/** Which post is open, and which posts stay listed although they left the filter. */
function useFeedOpenPost(initialId: string | null) {
  const [currentId, setCurrentId] = useState<string | null>(initialId);
  // Posts opened under the current scope and filter stay listed until either changes; the last one opened stays even then.
  const [keepIds, setKeepIds] = useState<string[]>(initialId ? [initialId] : []);
  const [openingFirstUnread, setOpeningFirstUnread] = useState(false);
  const lastOpenedRef = useRef(currentId);
  if (currentId) lastOpenedRef.current = currentId;
  const keepLastOpened = useCallback((filter: FeedItemFilter) => {
    setOpeningFirstUnread(false);
    // Only the unread list drops a post for having been opened.
    setKeepIds(filter === 'unread' && lastOpenedRef.current ? [lastOpenedRef.current] : []);
  }, []);
  const select = useCallback((itemId: string | null) => {
    setCurrentId(itemId);
    setOpeningFirstUnread(false);
    if (itemId) setKeepIds((previous) => previous.includes(itemId) ? previous : [...previous, itemId]);
  }, []);
  const showOnly = useCallback((itemId: string) => {
    setCurrentId(itemId);
    setOpeningFirstUnread(false);
    setKeepIds([itemId]);
  }, []);
  const openFirstUnread = useCallback((items: FeedItemSummary[]) => {
    setOpeningFirstUnread(false);
    const first = items.find((item) => !item.isRead);
    if (first) select(first.id);
  }, [select]);
  const openFirstUnreadNext = useCallback(() => setOpeningFirstUnread(true), []);
  return {
    currentId, keepIds, keepLastOpened, onRead: openingFirstUnread ? openFirstUnread : null, openFirstUnreadNext, select, setKeepIds, showOnly
  };
}

function useFeedItemList(remember: boolean) {
  const [initial] = useState(() => remember ? loadFeedViewMemory() : DEFAULT_FEED_VIEW_MEMORY);
  const [sourceId, setSourceIdState] = useState<string | null>(initial.sourceId);
  const [groupName, setGroupNameState] = useState<string | null>(initial.groupName);
  const [filter, setFilterState] = useState<FeedItemFilter>(initial.filter);
  const [query, setQuery] = useState(() => remember ? getFeedSessionQuery() : '');
  // The direction goes into the query, so oldest first starts from the oldest post of the scope, and J/K walk it as shown.
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>(initial.sortDirection);
  const { currentId, keepIds, keepLastOpened, onRead, openFirstUnreadNext, select, setKeepIds, showOnly } = useFeedOpenPost(initial.currentId);
  const filterRef = useRef(filter);
  filterRef.current = filter;
  const openRequestedPost = useCallback((itemId: string, nextSourceId: string | null) => {
    setSourceIdState(nextSourceId);
    setGroupNameState(null);
    setQuery('');
    showOnly(itemId);
  }, [showOnly]);
  useRequestedFeedPost(remember, openRequestedPost);
  const { fetchedItems, itemsLoaded } = useFeedItemsRead({
    filter, groupName, keepIds, onRead, order: sortDirection, query, sourceId
  });
  const items = fetchedItems;

  useEffect(() => {
    if (remember) saveFeedViewMemory({ currentId, filter, groupName, sortDirection, sourceId });
  }, [currentId, filter, groupName, remember, sortDirection, sourceId]);
  useEffect(() => {
    if (remember) setFeedSessionQuery(query);
  }, [query, remember]);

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
    openFirstUnreadNext();
  }, [openFirstUnreadNext, setSourceId]);
  const setFilter = useCallback((next: FeedItemFilter) => {
    setFilterState(next);
    keepLastOpened(next);
  }, [keepLastOpened]);
  const currentIndex = useMemo(() => items.findIndex((item) => item.id === currentId), [currentId, items]);
  const step = useCallback((delta: 1 | -1) => {
    if (items.length === 0) return;
    const nextIndex = currentIndex === -1 ? (delta === 1 ? 0 : items.length - 1)
      : Math.min(items.length - 1, Math.max(0, currentIndex + delta));
    select(items[nextIndex]!.id);
  }, [currentIndex, items, select]);

  return {
    currentId, currentIndex, filter, groupName, items, itemsLoaded, openAllFeeds, query, select, setFilter, setGroupName, setKeepIds, setQuery, setSortDirection, setSourceId,
    sortDirection, sourceId, step
  };
}

type FeedItemListState = ReturnType<typeof useFeedItemList>;

function useFeedListActions(list: FeedItemListState, t: Translate) {
  const { currentIndex, filter, groupName, items, query, setKeepIds, sourceId } = list;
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
    if (!repository || currentIndex === -1) return;
    const below = items.slice(currentIndex + 1).filter((item) => !item.isRead).map((item) => item.id);
    if (below.length === 0) return;
    await repository.setRead(below, true);
    announceRead(below);
  }, [announceRead, currentIndex, items]);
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
    currentId: list.currentId, filter: list.filter, groupName: list.groupName, items: list.items, itemsLoaded: list.itemsLoaded, openAllFeeds: list.openAllFeeds, query: list.query, select: list.select,
    setFilter: list.setFilter, setGroupName: list.setGroupName, setQuery: list.setQuery, setSourceId: list.setSourceId,
    setSortDirection: list.setSortDirection, sortDirection: list.sortDirection, sourceId: list.sourceId, step: list.step,
    ...actions, ...tasks, remoteSources, subscriptions,
    /** False until the first local read of subscriptions has settled, so an empty list is not shown before it is known to be empty. */
    subscriptionsLoaded: subscriptionsLoaded && remoteSourcesLoaded
  };
}
