import { listFeedSubscriptions } from '../../lib/core/feed/feedSubscriptions.js';
import { isWebListSelector, webListRuleOf } from '../../lib/core/feed/webListRule.js';
import { notifyRuntimeStateChanged } from '../ipc/runtimeStateChangedEvents.js';

import { createFeedFetcherDeps, openFeedDatabase, rescheduleFeedFetching, runFeedFetchExclusive } from './feedRuntime.js';
import { inspectWebList, saveWebListRule } from './feedWebListRule.js';

export function inspectWebListNow(url: string, links: string | null) {
  return inspectWebList(createFeedFetcherDeps(), url, links);
}

/** Saves a list rule once the fetches before it are done. */
export async function saveWebListRuleNow(input: Parameters<typeof saveWebListRule>[1]) {
  const outcome = await runFeedFetchExclusive(() => saveWebListRule(createFeedFetcherDeps(), input));
  if (outcome.kind === 'saved') {
    rescheduleFeedFetching();
    notifyRuntimeStateChanged('feed');
  }
  return outcome;
}

/** Subscriptions whose posts a CSS selector picks, with that selector. */
export function listWebListRules() {
  return listFeedSubscriptions(openFeedDatabase()).flatMap((subscription) => {
    const links = webListRuleOf(subscription.feedUrl);
    return links && isWebListSelector(links) ? [{ links, subscription }] : [];
  });
}
