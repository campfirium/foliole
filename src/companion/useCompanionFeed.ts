import { useEffect, useState } from 'react';

import type { FeedItemListQuery } from '../../lib/core/feed/feedItemQueries';
import type { FeedItem, FeedItemSummary } from '../../lib/core/feed/feedStore';
import {
  loadCompanionFeedItem,
  loadCompanionFeedItems,
  loadCompanionFeedSources,
  type FeedPhoneSource
} from '../shared/platform/companion/runtime/companionFeed';

/** `undefined` while loading; reloads whenever the key or `revision` changes. */
function useLoaded<T>(key: string, revision: number, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; value: T } | null>(null);
  useEffect(() => {
    let current = true;
    load().then(
      (value) => { if (current) setState({ key, value }); },
      (error: unknown) => { console.error('[feed] could not load', error); }
    );
    return () => { current = false; };
    // `load` closes over the inputs that `key` already names.
  }, [key, revision]);
  return state?.key === key ? state.value : undefined;
}

export function useCompanionFeedSources(revision: number): FeedPhoneSource[] | undefined {
  return useLoaded('sources', revision, loadCompanionFeedSources);
}

export function useCompanionFeedItems(query: FeedItemListQuery, revision: number): FeedItemSummary[] | undefined {
  return useLoaded(JSON.stringify(query), revision, () => loadCompanionFeedItems(query));
}

export function useCompanionFeedItem(id: string, revision: number): FeedItem | null | undefined {
  return useLoaded(id, revision, () => loadCompanionFeedItem(id));
}
