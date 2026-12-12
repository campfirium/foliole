import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { getCompanionReadingScope, subscribeCompanionReadingScope } from '../shared/platform/companion/reading/companionReadingScope';
import {
  getCompanionExternalVisibility, subscribeCompanionExternalVisibility, wasCompanionExternalFolderHidden
} from '../shared/platform/companion/sync/companionExternalVisibility';
import { searchCompanionFullTextPage, type CompanionFullTextSearchResults, type CompanionSearchCursors } from '../shared/platform/companionFullTextSearch';

const PAGE_SIZE = 20;
type Status = 'idle' | 'loading' | 'ready' | 'error';
type Loaded = { scope: object; revision: number; results: CompanionFullTextSearchResults; next: CompanionSearchCursors };
const hasNext = (next: CompanionSearchCursors) => Boolean(next.topics || next.pdf || next.external);

export function useCompanionSearch(query: string) {
  const scope = useSyncExternalStore(subscribeCompanionReadingScope, getCompanionReadingScope);
  const visibility = useSyncExternalStore(subscribeCompanionExternalVisibility, getCompanionExternalVisibility);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [feedCount, setFeedCount] = useState(PAGE_SIZE);
  const [refresh, setRefresh] = useState(0);
  const loadedRef = useRef<Loaded | null>(null);
  const pageAbort = useRef<AbortController | null>(null);
  const normalizedQuery = query.trim();
  useEffect(() => {
    setLoaded(null);
    loadedRef.current = null;
    setFeedCount(PAGE_SIZE);
    setStatus(normalizedQuery ? 'loading' : 'idle');
    if (!normalizedQuery) return;
    const controller = new AbortController();
    pageAbort.current = controller;
    const { revision } = getCompanionExternalVisibility();
    searchCompanionFullTextPage(normalizedQuery, { pageSize: PAGE_SIZE }, controller.signal).then(({ next, ...results }) => {
      if (controller.signal.aborted) return;
      const first = { scope, revision, results, next };
      loadedRef.current = first;
      setLoaded(first);
      setStatus('ready');
    }).catch(() => {
      if (!controller.signal.aborted) setStatus('error');
    });
    return () => { controller.abort(); pageAbort.current?.abort(); };
  }, [normalizedQuery, refresh, scope]);

  const results = useMemo(() => {
    if (loaded?.scope !== scope) return null;
    if (loaded.revision === visibility.revision) return loaded.results;
    return { ...loaded.results, external: loaded.results.external.filter(result =>
      !wasCompanionExternalFolderHidden(result.folder_id, loaded.revision, visibility)) };
  }, [loaded, scope, visibility]);
  const shown = results ? { ...results, feed: results.feed.slice(0, feedCount) } : null;

  // Each page is its own short read that resumes after the last row shown; a page that fails leaves the list as it is.
  const loadMore = async () => {
    const current = loadedRef.current;
    if (!current || !normalizedQuery) return;
    setFeedCount((count) => count + PAGE_SIZE);
    if (!hasNext(current.next)) return;
    pageAbort.current?.abort();
    const controller = new AbortController();
    pageAbort.current = controller;
    try {
      const { next, ...page } = await searchCompanionFullTextPage(normalizedQuery, { cursors: current.next, pageSize: PAGE_SIZE }, controller.signal);
      if (controller.signal.aborted || loadedRef.current !== current) return;
      const merged = mergePage(current, page, next);
      loadedRef.current = merged;
      setLoaded(merged);
    } catch { /* the next tap on Load more asks for the same page again */ }
  };
  return {
    results: shown, status, loadMore,
    refresh: () => setRefresh((value) => value + 1),
    hasMore: Boolean(loaded && (hasNext(loaded.next) || loaded.results.feed.length > feedCount))
  };
}

function appendNew<T>(existing: T[], more: T[], key: (row: T) => string) {
  const seen = new Set(existing.map(key));
  return [...existing, ...more.filter((row) => !seen.has(key(row)))];
}

function mergePage(current: Loaded, page: CompanionFullTextSearchResults, next: CompanionSearchCursors): Loaded {
  return { ...current, next, results: {
    ...current.results,
    topics: appendNew(current.results.topics, page.topics, (row) => row.nodeId),
    pdf: appendNew(current.results.pdf, page.pdf, (row) => `${row.attachment_id}:${row.page}`),
    external: appendNew(current.results.external, page.external, (row) => row.document_id)
  } };
}
