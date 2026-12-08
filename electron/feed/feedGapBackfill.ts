import type { NormalizedFeedItem } from '../../lib/core/feed/normalizeFeedItem.js';
import type { FeedPagination, FeedResponseInput, FeedResponseResult } from '../../lib/core/feed/processFeedResponse.js';

import { requestFeed, type FeedFetch } from './feedHttp.js';

/** Older pages one subscription may read to close a gap. */
export const FEED_BACKFILL_PAGE_LIMIT = 5;
/** Older pages one refresh round may read across all subscriptions. */
export const FEED_BACKFILL_ROUND_PAGES = 20;
/** Pause before each older page, so one site is not asked in quick succession. */
export const FEED_BACKFILL_PAGE_SPACING_MS = 2000;

export interface FeedBackfillBudget {
  pages: number;
}

export function createFeedBackfillBudget(): FeedBackfillBudget {
  return { pages: FEED_BACKFILL_ROUND_PAGES };
}

export interface FeedBackfillDeps {
  fetch: FeedFetch;
  process: (input: FeedResponseInput) => Promise<FeedResponseResult>;
  /** Waits between older pages; tests pass a quicker one. */
  sleep?: (ms: number) => Promise<void>;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function wordpressPage(feedUrl: string, page: number) {
  const url = new URL(feedUrl);
  url.searchParams.set('paged', String(page));
  return url.toString();
}

/**
 * Reads a feed's older pages after a gap, stopping at the first page that
 * holds a post known before this refresh (the gap is closed). Pages go through
 * the same request rules as the feed itself, without conditional headers;
 * only same-site addresses not read yet are followed. A failing page ends the
 * search; what was read before it is kept.
 */
export async function pageBackForGap(deps: FeedBackfillDeps, input: {
  allowPrivateNetwork: boolean;
  budget: FeedBackfillBudget;
  feedUrl: string;
  finalUrl: string;
  isKnown: (items: NormalizedFeedItem[]) => Promise<boolean>;
  pagination: FeedPagination | null | undefined;
}) {
  const origin = new URL(input.finalUrl).origin;
  const visited = new Set([input.feedUrl, input.finalUrl]);
  const items: NormalizedFeedItem[] = [];
  let pagination = input.pagination ?? null;
  for (let page = 2; pagination && page <= FEED_BACKFILL_PAGE_LIMIT + 1 && input.budget.pages > 0; page += 1) {
    const url = pagination.kind === 'link' ? pagination.url : wordpressPage(input.feedUrl, page);
    if (visited.has(url) || new URL(url).origin !== origin) break;
    visited.add(url);
    input.budget.pages -= 1;
    await (deps.sleep ?? wait)(FEED_BACKFILL_PAGE_SPACING_MS);
    let parsed: FeedResponseResult;
    try {
      const response = await requestFeed(deps.fetch, { allowPrivateNetwork: input.allowPrivateNetwork, url });
      if (response.kind !== 'ok') break;
      parsed = await deps.process({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
    } catch {
      break;
    }
    if (parsed.kind !== 'feed' || parsed.items.length === 0) break;
    items.push(...parsed.items);
    if (await input.isKnown(parsed.items)) return { items, joined: true };
    // WordPress pages carry no link of their own; a linked feed must link on.
    pagination = pagination.kind === 'wordpress' ? pagination : parsed.pagination?.kind === 'link' ? parsed.pagination : null;
  }
  return { items, joined: false };
}
