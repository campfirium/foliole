import type { OpmlFeedEntry } from '../../lib/core/feed/opml.js';

import { addFeedSubscription, addUnfetchedFeedSubscription, type FeedFetcherDeps } from './feedFetcher.js';

/** At most this many feeds are fetched at once during an OPML import. */
export const FEED_IMPORT_CONCURRENCY = 5;

export interface FeedImportFailure {
  error: string;
  feedUrl: string;
  title: string;
}

export interface FeedImportReport {
  /** Subscribed and fetched. */
  added: number;
  /** Already subscribed: left as they are. */
  existing: number;
  /** Subscribed but not fetched yet: kept in the list and retried. */
  failed: FeedImportFailure[];
  inserted: number;
}

/**
 * Subscribes to the chosen OPML entries, fetching five at a time. Every entry
 * becomes a subscription; one that cannot be reached or read is marked failing.
 */
export async function importFeedSubscriptions(deps: FeedFetcherDeps, entries: OpmlFeedEntry[], concurrency = FEED_IMPORT_CONCURRENCY) {
  const report: FeedImportReport = { added: 0, existing: 0, failed: [], inserted: 0 };
  let next = 0;
  const worker = async () => {
    while (next < entries.length) {
      const entry = entries[next]!;
      next += 1;
      const input = { groupName: entry.groupName, siteUrl: entry.siteUrl, title: entry.title, url: entry.feedUrl };
      try {
        const result = await addFeedSubscription(deps, input);
        if (!result.created) {
          report.existing += 1;
        } else {
          report.added += 1;
          report.inserted += result.inserted;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        await addUnfetchedFeedSubscription(deps, input, message);
        report.failed.push({ error: message, feedUrl: entry.feedUrl, title: entry.title });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, entries.length)) }, worker));
  return report;
}
