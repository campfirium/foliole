import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import { getFeedItem, getFeedSubscription, recordFeedFullTextAnswer, replaceFeedItemWithFullText } from '../../lib/core/feed/feedStore.js';
import type { FeedFullTextResult, FeedFullTextStatus } from '../../lib/platform/nativeFeedContract.js';

import type { FeedArticleInput, FeedArticleResult } from './feedArticleExtract.js';
import type { FeedFullTextJob, FeedFullTextRunOutcome } from './feedFullTextQueue.js';
import { FeedHttpError, requestFeed, type FeedFetch } from './feedHttp.js';

export type { FeedFullTextResult, FeedFullTextStatus };

const ARTICLE_ACCEPT = 'text/html, application/xhtml+xml;q=0.9, */*;q=0.1';

export interface FeedFullTextDeps {
  extract: (input: FeedArticleInput) => Promise<FeedArticleResult>;
  fetch: FeedFetch;
  now?: () => number;
  sidecarPath: () => string;
  withDatabase: <T>(run: (sqlite: DatabaseMigrationTarget) => T) => Promise<T>;
}

export interface FeedFullTextTarget {
  allowPrivateNetwork: boolean;
  /** Automatic full text is on for the subscription and not paused. */
  autoFullText: boolean;
  host: string;
  itemId: string;
  sourceId: string;
  url: string;
  wordCount: number;
}

function done(status: FeedFullTextStatus, message: string | null = null): FeedFullTextRunOutcome<FeedFullTextResult> {
  return { kind: 'done', result: { message, status } };
}

/** The post's page and whether this computer is the one that fetches its subscription. */
export async function resolveFeedFullTextTarget(deps: FeedFullTextDeps, itemId: string):
  Promise<FeedFullTextTarget | FeedFullTextResult> {
  return deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    const item = getFeedItem(sqlite, itemId);
    if (!item) return { message: 'Post not found.', status: 'failed' };
    const subscription = getFeedSubscription(sqlite, item.sourceId);
    if (!subscription) return { message: null, status: 'not_fetcher' };
    if (!item.url) return { message: 'This post has no web page.', status: 'failed' };
    let host: string;
    try {
      host = new URL(item.url).hostname.toLowerCase();
    } catch {
      return { message: 'This post has no valid web page address.', status: 'failed' };
    }
    return {
      allowPrivateNetwork: subscription.allowPrivateNetwork,
      autoFullText: subscription.autoFullText && !subscription.autoFullTextPaused,
      host, itemId, sourceId: item.sourceId, url: item.url, wordCount: item.wordCount
    };
  });
}

/** Fetches one post's page, extracts the article and keeps it when it is longer than what the post has. */
export async function fetchFeedItemFullText(deps: FeedFullTextDeps, target: FeedFullTextTarget):
  Promise<FeedFullTextRunOutcome<FeedFullTextResult>> {
  const now = deps.now ?? Date.now;
  let response: Awaited<ReturnType<typeof requestFeed>>;
  try {
    response = await requestFeed(deps.fetch, { accept: ARTICLE_ACCEPT, allowPrivateNetwork: target.allowPrivateNetwork, url: target.url }, now());
  } catch (error) {
    return done('failed', error instanceof FeedHttpError || error instanceof Error ? error.message : String(error));
  }
  if (response.kind === 'not-modified') return done('failed', 'The page answered without content.');
  if (response.kind === 'http-error') {
    if (response.status === 429) {
      return { kind: 'rate-limited', result: { message: 'The site asked to wait before more requests.', status: 'rate_limited' }, retryAfterMs: response.retryAfterMs };
    }
    if (response.status === 401 || response.status === 403) return done('blocked', `The site refused the request (HTTP ${response.status}).`);
    return done('failed', `The page answered HTTP ${response.status}.`);
  }
  const article = await deps.extract({ bytes: response.bytes, contentType: response.contentType, url: response.finalUrl });
  if (article.kind === 'blocked') return done('blocked', 'The site showed a verification page instead of the article.');
  if (article.kind === 'no-article') return done('failed', 'No article text was found on the page.');
  if (article.kind === 'too-large') return done('failed', 'The article is larger than 512 KB.');
  if (article.wordCount <= target.wordCount) return done('not_longer');
  const replaced = await deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    return replaceFeedItemWithFullText(sqlite, {
      content: article.content, itemId: target.itemId, now: new Date(now()).toISOString(), wordCount: article.wordCount
    });
  });
  return replaced ? done('updated') : done('failed', 'Post not found.');
}

/**
 * Runs a queued job. The post is read again so a post removed meanwhile is
 * skipped, and so is an automatic one whose subscription turned automatic full
 * text off or paused it meanwhile. The site's answer counts toward that pause.
 */
export async function runFeedFullTextJob(deps: FeedFullTextDeps, job: FeedFullTextJob) {
  const target = await resolveFeedFullTextTarget(deps, job.itemId);
  if ('status' in target) return { kind: 'done' as const, result: target };
  if (!job.manual && !target.autoFullText) return done('failed', 'Automatic full text is off or paused for this subscription.');
  const outcome = await fetchFeedItemFullText(deps, target);
  const status = outcome.result.status;
  if (status === 'blocked' || status === 'updated' || status === 'not_longer') {
    await deps.withDatabase((sqlite) => recordFeedFullTextAnswer(sqlite, target.sourceId, status === 'blocked'));
  }
  return outcome;
}
