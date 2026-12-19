import type { FeedSubscription } from '../../lib/core/feed/feedSubscriptions.js';
import { webListFragment, webListRuleOf } from '../../lib/core/feed/webListRule.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { assertWebPageSelectors, WebPageRuleError } from '../database/webPageRuleSettings.js';
import { loadFeedFetchSettings } from '../feed/feedRuntime.js';
import { inspectWebListNow, listWebListRules, saveWebListRuleNow } from '../feed/feedWebListRuntime.js';

type Result = { error: string; status: number } | { payload: Record<string, unknown> };

const MAX_SELECTOR = 1000;
const SHOWN_POSTS = 30;
const SHOWN_POSTS_PER_LIST = 5;

const REFUSALS = {
  'other-computer': 'subscription_fetched_by_another_computer',
  taken: 'list_already_subscribed',
  'unknown-subscription': 'subscription_not_found'
} as const;

function projectSubscription(subscription: FeedSubscription) {
  const { feedUrl, id, lastError, title } = subscription;
  return { id, last_error: lastError, links_selector: webListRuleOf(feedUrl), title, url: feedUrl.slice(0, feedUrl.length - webListFragment(feedUrl).length) };
}

/** The selector as it would be saved, or why it cannot be. */
export function prepareLinksSelector(value: string) {
  const links = value.trim();
  if (!links || links.length > MAX_SELECTOR) throw new WebPageRuleError('invalid_rule');
  assertWebPageSelectors([links]);
  // One that starts like an address shape would be read as one; no valid selector does.
  if (links.startsWith('/')) throw new WebPageRuleError('invalid_selector');
  return links;
}

export function projectWebListRules() {
  return listWebListRules().map(({ subscription }) => projectSubscription(subscription));
}

/** Shows the posts a selector picks or, without one, what adding the page as a subscription offers. */
export async function inspectWebListForAgent(url: string, links: string | null): Promise<Result> {
  const read = await inspectWebListNow(url, links);
  const shared = { untrusted_content: true, url };
  if (read.kind === 'failed') {
    return { payload: { ...shared, result: { http_status: read.httpStatus, message: read.message, reason: read.reason, status: 'failed' } } };
  }
  const post = (entry: { publishedAt: string | null; title: string; url: string | null }) =>
    ({ published_at: entry.publishedAt, title: entry.title, url: entry.url });
  const { finalUrl, parsed } = read;
  if (parsed.kind === 'feed') {
    return { payload: { ...shared, final_url: finalUrl, result: {
      post_count: parsed.items.length, posts: parsed.items.slice(0, SHOWN_POSTS).map(post), status: links ? 'posts' : 'feed'
    } } };
  }
  return { payload: { ...shared, final_url: finalUrl, result: {
    declared_feeds: parsed.candidates,
    lists: (parsed.web?.lists ?? []).map(({ entries }) => ({ post_count: entries.length, posts: entries.slice(0, SHOWN_POSTS_PER_LIST).map(post) })),
    status: 'lists'
  } } };
}

/** Follows the links a selector picks on a page, in the subscription the page has or in a new one. */
export async function saveWebListRuleForAgent(input: { links: string; subscriptionId: string | null; url: string }): Promise<Result> {
  const links = prepareLinksSelector(input.links);
  if (!await runWithDatabaseConnectionOwner(() => loadFeedFetchSettings().enabled)) return { error: 'feed_disabled', status: 409 };
  const outcome = await saveWebListRuleNow({ ...input, links });
  if (outcome.kind === 'failed') return { error: outcome.reason === 'no_posts' ? 'no_posts_found' : `page_${outcome.reason}`, status: 409 };
  if (outcome.kind === 'several') {
    return { payload: { status: 'several_subscriptions', subscriptions: outcome.subscriptions.map(projectSubscription) } };
  }
  if (outcome.kind !== 'saved') return { error: REFUSALS[outcome.kind], status: outcome.kind === 'unknown-subscription' ? 404 : 409 };
  return { payload: {
    new_post_count: outcome.inserted, post_count: outcome.postCount, status: outcome.created ? 'subscribed' : 'changed',
    subscription: projectSubscription(outcome.subscription)
  } };
}
