import type { WebPageLists } from '../../lib/core/feed/webListExtract.js';
import { webListAddress, webListRuleOf } from '../../lib/core/feed/webListRule.js';

import { FeedStatusError, FeedSubscriptionError, findMovedFeed, loadFeed, sniffFeed, type FeedLoadDeps, type FeedOkResponse } from './feedDiscovery.js';

/**
 * No feed, but the page has post lists to pick from. Callers that cannot ask
 * the user (import) treat it like any other page without a feed.
 */
export class FeedWebPageError extends FeedSubscriptionError {
  constructor(readonly webPage: WebPageLists & { url: string }) {
    super('No feed was found at this address.');
  }
}

/** Finds the feed to subscribe to behind an address the user or an import gave. */
export async function loadSubscribableFeed(deps: FeedLoadDeps, url: string, siteUrl: string | null, allowPrivateNetwork: boolean) {
  let loaded: Awaited<ReturnType<typeof loadFeed>> & { feedUrl?: string };
  const shape = webListRuleOf(url);
  try {
    loaded = await loadFeed(deps, url, allowPrivateNetwork);
  } catch (error) {
    if (!(error instanceof FeedStatusError) || shape) throw error;
    const moved = await findMovedFeed(deps, { allowPrivateNetwork, feedUrl: url, siteUrl, status: error.status });
    if (!moved) throw error;
    loaded = moved;
  }
  if (loaded.parsed.kind === 'page') {
    const pageUrl = (loaded.response as FeedOkResponse).finalUrl;
    const { anchors, candidates, web } = loaded.parsed;
    try {
      loaded = await sniffFeed(deps, pageUrl, candidates, allowPrivateNetwork, anchors);
    } catch (error) {
      // A page without a feed can still be followed through its own list of posts.
      if (!(error instanceof FeedSubscriptionError) || !web?.lists.length) throw error;
      throw new FeedWebPageError({ ...web, url: pageUrl });
    }
  }
  const { parsed } = loaded;
  if (parsed.kind === 'page') throw new FeedSubscriptionError('No feed was found at this address.');
  const response = loaded.response as FeedOkResponse;
  const moved = response.movedTo && shape ? webListAddress(response.movedTo, shape) : response.movedTo;
  return { feedUrl: moved ?? loaded.feedUrl ?? url, parsed, response };
}
