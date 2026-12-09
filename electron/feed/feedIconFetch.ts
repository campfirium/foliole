import { feedIconCandidates, feedIconDataUri, feedIconNeedsCheck, saveFeedIcon } from '../../lib/core/feed/feedIcon.js';
import type { FeedSubscription } from '../../lib/core/feed/feedStore.js';

import type { FeedFetcherDeps } from './feedFetcher.js';
import { requestFeed } from './feedHttp.js';

const MAX_ICON_ATTEMPTS = 4;

function siteAddress(subscription: FeedSubscription) {
  for (const value of [subscription.siteUrl, subscription.feedUrl]) {
    try {
      if (value && /^https?:$/.test(new URL(value).protocol)) return value;
    } catch {
      // Try the next address.
    }
  }
  return null;
}

/**
 * Looks for the site's small icon at most once a month (a miss: once a week) and stores it on the
 * subscription's sync record, so the computers that do not fetch the feed get it without any request.
 * Only the subscription's own site is contacted; a failure is silent and leaves the letter avatar.
 */
export async function refreshFeedIcon(deps: FeedFetcherDeps, subscription: FeedSubscription) {
  const now = (deps.now ?? Date.now)();
  const due = await deps.withDatabase((sqlite) => feedIconNeedsCheck(sqlite, subscription.id, now));
  if (!due) return;
  const page = siteAddress(subscription);
  let icon: string | null = null;
  if (page) {
    try {
      const response = await requestFeed(deps.fetch, { accept: 'text/html,*/*;q=0.1', allowPrivateNetwork: subscription.allowPrivateNetwork, url: page });
      const html = response.kind === 'ok' ? new TextDecoder().decode(response.bytes) : '';
      const base = response.kind === 'ok' ? response.finalUrl : page;
      for (const candidate of feedIconCandidates(html, base).slice(0, MAX_ICON_ATTEMPTS)) {
        try {
          const image = await requestFeed(deps.fetch, { accept: 'image/*,*/*;q=0.1', allowPrivateNetwork: subscription.allowPrivateNetwork, url: candidate });
          icon = image.kind === 'ok' ? feedIconDataUri(image.bytes) : null;
        } catch {
          icon = null;
        }
        if (icon) break;
      }
    } catch {
      icon = null;
    }
  }
  const at = new Date(now).toISOString();
  await deps.withDatabase((sqlite) => saveFeedIcon(sqlite, subscription.id, icon, at));
}
