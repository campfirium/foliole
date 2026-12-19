import type { DatabaseMigrationTarget } from '../../lib/core/database/migrationTypes.js';
import { ensureFeedSidecar } from '../../lib/core/feed/feedSidecarSchema.js';
import { getFeedItem } from '../../lib/core/feed/feedStore.js';
import type { FeedFullTextResult } from '../../lib/platform/nativeFeedContract.js';

import { fetchFeedItemFullText, type FeedFullTextDeps, resolveFeedFullTextTarget } from './feedFullText.js';

/** A post by its id, or by the address of its web page. */
export type FeedPostReference = { id: string } | { url: string };

export interface RefetchedFeedPost {
  id: string;
  title: string;
  url: string | null;
  wordCount: number;
  wordCountBefore: number;
}

export type FeedRefetchOutcome =
  | { kind: 'not-found' }
  /** Several subscriptions carry this page; the caller picks one by id. */
  | { kind: 'several'; posts: { id: string; siteName: string | null; title: string }[] }
  | { kind: 'fetched'; post: RefetchedFeedPost; result: FeedFullTextResult };

function findPosts(sqlite: DatabaseMigrationTarget, reference: FeedPostReference) {
  if ('id' in reference) {
    const item = getFeedItem(sqlite, reference.id);
    return item ? [item] : [];
  }
  const rows = sqlite.prepare('SELECT id FROM feed.feed_items WHERE url = ? ORDER BY sort_at DESC, id').all(reference.url) as { id: string }[];
  return rows.map(({ id }) => getFeedItem(sqlite, id)!);
}

/**
 * Fetches one post's page again with the rules saved now and replaces its body, even by a shorter one. A
 * post in the library is refused, since its Topic keeps the text it was saved with. It skips the full text queue, whose
 * waiting request for the same post may predate the rule, and answers at once when the site asks to wait.
 */
export async function refetchFeedPost(deps: FeedFullTextDeps, reference: FeedPostReference): Promise<FeedRefetchOutcome> {
  const read = (by: FeedPostReference) => deps.withDatabase((sqlite) => {
    ensureFeedSidecar(sqlite, deps.sidecarPath());
    return findPosts(sqlite, by);
  });
  const posts = await read(reference);
  const before = posts[0];
  if (!before) return { kind: 'not-found' };
  if (posts.length > 1) return { kind: 'several', posts: posts.map(({ id, siteName, title }) => ({ id, siteName, title })) };
  const fetched = (result: FeedFullTextResult, wordCount = before.wordCount): FeedRefetchOutcome => ({
    kind: 'fetched', post: { id: before.id, title: before.title, url: before.url, wordCount, wordCountBefore: before.wordCount }, result
  });
  if (before.libraryState !== 'none') return fetched({ message: null, status: 'in_library' });
  const target = await resolveFeedFullTextTarget(deps, before.id);
  if ('status' in target) return fetched(target);
  const { result } = await fetchFeedItemFullText(deps, target, true);
  const after = result.status === 'updated' ? (await read({ id: before.id }))[0] : undefined;
  return fetched(result, after?.wordCount);
}
