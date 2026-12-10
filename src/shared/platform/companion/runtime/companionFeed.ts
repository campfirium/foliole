import { readFeedItemScrollRatioPort, saveFeedItemProgressPort } from '../../../../../lib/core/feed/feedItemProgress';
import type { FeedItemListQuery } from '../../../../../lib/core/feed/feedItemQueries';
import { saveFeedItemToLibrary, type FeedLibrarySaveResult } from '../../../../../lib/core/feed/feedLibrarySave';
import {
  getFeedItemPort,
  listFeedItemsPort,
  listFeedSourcesPort,
  markFeedItemsReadPort,
  setFeedItemStatePort,
  type FeedPhoneSource
} from '../../../../../lib/core/feed/feedPortQueries';
import { isFeedSidecarAttached } from '../../../../../lib/core/feed/feedSidecarPort';
import type { FeedItem, FeedItemSummary } from '../../../../../lib/core/feed/feedStore';
import { feedTopicNodeIdFor } from '../../../../../lib/core/feed/feedTopicId';
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { getCompanionRuntimeCapability, hasCompanionLocalDatabase } from '../../companionRuntimeCapabilities';
import { runCompanionSyncMutationTask } from '../sync/mutation/companionSyncMutationRevision';

import { readIosCompanionDatabase, writeIosCompanionDatabase } from './iosCompanionActiveDatabase';
import { iosCompanionHostName } from './iosCompanionMutationState';

export type { FeedPhoneSource };

/**
 * Feed on the phones: posts arrive by sync into their own database file beside the
 * library (never in the phone backup). Phones read, mark, search and save; they never fetch.
 */
function hasFeedDatabase() {
  return hasCompanionLocalDatabase(getCompanionRuntimeCapability());
}

/** Reads nothing when the Feed file could not be attached; the rest of the App keeps working. */
function readFeed<T>(empty: T, task: (db: DbPort) => Promise<T>) {
  if (!hasFeedDatabase()) return Promise.resolve(empty);
  return readIosCompanionDatabase(async (db) => (await isFeedSidecarAttached(db) ? task(db) : empty));
}

export function loadCompanionFeedSources() {
  return readFeed<FeedPhoneSource[]>([], listFeedSourcesPort);
}

export function loadCompanionFeedItems(query: FeedItemListQuery) {
  return readFeed<FeedItemSummary[]>([], (db) => listFeedItemsPort(db, query));
}

export function loadCompanionFeedItem(id: string) {
  return readFeed<FeedItem | null>(null, (db) => getFeedItemPort(db, id));
}

export function loadCompanionFeedItemProgress(id: string) {
  return readFeed<number | null>(null, (db) => readFeedItemScrollRatioPort(db, id));
}

export function saveCompanionFeedItemProgress(itemId: string, progress: { opened?: boolean; scrollRatio?: number }) {
  if (!hasFeedDatabase()) return Promise.resolve(false);
  return runCompanionSyncMutationTask(
    () => writeIosCompanionDatabase(
      async (db) => (await isFeedSidecarAttached(db) ? saveFeedItemProgressPort(db, { itemId, ...progress }) : false),
      { kind: 'usage' }
    ),
    { kind: 'nodes', nodeIds: [] }
  );
}

/**
 * Read and ignored marks sync to every device. They are Feed data, not library data:
 * the phone backup does not carry them, so they do not mark it stale.
 */
export function setCompanionFeedItemState(field: 'read' | 'ignored', itemIds: readonly string[], value: boolean) {
  return runCompanionSyncMutationTask(
    () => writeIosCompanionDatabase((db) => setFeedItemStatePort(db, { field, itemIds, value }), { kind: 'usage' }),
    { kind: 'nodes', nodeIds: [] }
  );
}

export function markAllCompanionFeedItemsRead(query: Omit<FeedItemListQuery, 'keepIds' | 'limit'>) {
  return runCompanionSyncMutationTask(
    () => writeIosCompanionDatabase((db) => markFeedItemsReadPort(db, query), { kind: 'usage' }),
    { kind: 'nodes', nodeIds: [] }
  );
}

/** Saves a post as a Topic in the Inbox, the same Topic any other device would create for it. */
export function saveCompanionFeedItem(itemId: string) {
  return runCompanionSyncMutationTask(
    () => writeIosCompanionDatabase((db) => db.transaction(async (tx): Promise<FeedLibrarySaveResult> => {
      const item = await getFeedItemPort(tx, itemId);
      if (!item) throw new Error('feed_item_unavailable');
      return saveFeedItemToLibrary(tx, { hostName: await iosCompanionHostName(tx), item });
    }), { kind: 'business' }),
    { kind: 'nodes', nodeIds: [feedTopicNodeIdFor(itemId)], structure: true, metadata: true }
  );
}
