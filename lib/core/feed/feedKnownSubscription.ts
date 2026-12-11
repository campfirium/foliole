import type { DatabaseMigrationTarget } from '../database/migrationTypes.js';

import { findFeedSourceByFormerAddress } from './feedAddressAliases.js';
import { findFeedSubscriptionByUrl, getFeedSubscription } from './feedSubscriptions.js';

/** The subscription at this address, or the one that has since moved away from it. Requires the feed sidecar. */
export function findKnownFeedSubscription(sqlite: DatabaseMigrationTarget, feedUrl: string) {
  const current = findFeedSubscriptionByUrl(sqlite, feedUrl);
  if (current) return current;
  const sourceId = findFeedSourceByFormerAddress(sqlite, feedUrl);
  return sourceId ? getFeedSubscription(sqlite, sourceId) : null;
}
