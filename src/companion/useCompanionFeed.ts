import { useEffect, useState } from 'react';

import type { FeedItemListQuery } from '../../lib/core/feed/feedItemQueries';
import type { FeedItem, FeedItemSummary } from '../../lib/core/feed/feedStore';
import {
  loadCompanionFeedItem,
  loadCompanionFeedItems,
  loadCompanionFeedSources,
  type FeedPhoneSource
} from '../shared/platform/companion/runtime/companionFeed';
import { subscribeCompanionFeedReceived } from '../shared/platform/companion/runtime/companionFeedChanges';

/**
 * What each Feed page last showed. Switching pages remounts them, so without it every switch paints one
 * empty page before SQLite answers.
 */
const shown = new Map<string, unknown>();
const SHOWN_LIMIT = 20;
/** A sync writes posts one by one; what is on screen is read again at most this often while it runs. */
const RECEIVED_RELOAD_DELAY_MS = 1_000;

export function resetCompanionFeedCacheForTests() {
  shown.clear();
}

function remember(key: string, value: unknown) {
  shown.delete(key);
  shown.set(key, value);
  const oldest = shown.keys().next();
  if (shown.size > SHOWN_LIMIT && !oldest.done) shown.delete(oldest.value);
}

/**
 * Reloads whenever the key or `revision` changes. Until the answer arrives it keeps what was last shown
 * (under `cacheKey`, or else by this same page); `undefined` only when there is nothing yet.
 * With `followSync` it also reloads as sync brings Feed data in.
 */
function useLoaded<T>(key: string, revision: number, load: () => Promise<T>, cacheKey: string | null,
  followSync: boolean) {
  const [state, setState] = useState<{ key: string; value: T } | null>(null);
  useEffect(() => {
    let current = true;
    let loading = false;
    let stale = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    // A read in progress is let finish, so a long sync cannot keep discarding answers.
    const reloadSoon = () => {
      stale = true;
      if (!loading && timer === null) timer = setTimeout(read, RECEIVED_RELOAD_DELAY_MS);
    };
    const read = () => {
      timer = null;
      stale = false;
      loading = true;
      void load().then(
        (value) => {
          if (!current) return;
          if (cacheKey !== null) remember(cacheKey, value);
          setState({ key, value });
        },
        (error: unknown) => { console.error('[feed] could not load', error); }
      ).finally(() => {
        loading = false;
        if (current && stale) reloadSoon();
      });
    };
    const unsubscribe = followSync ? subscribeCompanionFeedReceived(reloadSoon) : null;
    read();
    return () => {
      current = false;
      unsubscribe?.();
      if (timer !== null) clearTimeout(timer);
    };
    // `load` and `cacheKey` close over the inputs that `key` already names.
  }, [key, revision]);
  if (state?.key === key) return state.value;
  const cached = cacheKey === null ? undefined : shown.get(cacheKey) as T | undefined;
  return cached !== undefined ? cached : state?.value;
}

export function useCompanionFeedSources(revision: number): FeedPhoneSource[] | undefined {
  return useLoaded('sources', revision, loadCompanionFeedSources, 'sources', true);
}

export function useCompanionFeedItems(query: FeedItemListQuery, revision: number): FeedItemSummary[] | undefined {
  // The post just read is kept by `keepIds`, and more pages only lengthen it: one list keeps one entry.
  const list = { ...query };
  delete list.keepIds;
  delete list.limit;
  return useLoaded(JSON.stringify(query), revision, () => loadCompanionFeedItems(query), `items:${JSON.stringify(list)}`, true);
}

/**
 * While the next post loads this answers with the one already on screen, so check its `id`.
 * It does not follow sync, so the text never changes under the reader.
 */
export function useCompanionFeedItem(id: string, revision: number): FeedItem | null | undefined {
  return useLoaded(id, revision, () => loadCompanionFeedItem(id), null, false);
}
