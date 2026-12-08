import { getFeedItem, listFeedItems, listFeedSubscriptions } from '../../lib/core/feed/feedStore.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { asBoolean, asString } from '../ipc/commandParsers.js';

import { addFeedSubscription, refreshAllFeedSubscriptions } from './feedFetcher.js';
import { assertFeedPreviewEnabled, createFeedFetcherDeps, openFeedDatabase } from './feedRuntime.js';

const FEED_COMMANDS = new Set<string>(Object.values({
  add: NATIVE_COMMANDS.addFeedSubscription,
  get: NATIVE_COMMANDS.getFeedItem,
  items: NATIVE_COMMANDS.listFeedItems,
  refresh: NATIVE_COMMANDS.refreshFeedSubscriptions,
  subscriptions: NATIVE_COMMANDS.listFeedSubscriptions
}));

export function handleFeedCommand(command: string, args: Record<string, unknown>) {
  if (!FEED_COMMANDS.has(command)) return undefined;
  assertFeedPreviewEnabled();
  if (command === NATIVE_COMMANDS.listFeedSubscriptions) return listFeedSubscriptions(openFeedDatabase());
  if (command === NATIVE_COMMANDS.listFeedItems) {
    const sqlite = openFeedDatabase();
    return args.sourceId === undefined ? listFeedItems(sqlite) : listFeedItems(sqlite, { sourceId: asString(args.sourceId, 'sourceId') });
  }
  if (command === NATIVE_COMMANDS.getFeedItem) return getFeedItem(openFeedDatabase(), asString(args.itemId, 'itemId'));
  if (command === NATIVE_COMMANDS.addFeedSubscription) {
    return addFeedSubscription(createFeedFetcherDeps(), {
      allowPrivateNetwork: args.allowPrivateNetwork === undefined ? false : asBoolean(args.allowPrivateNetwork, 'allowPrivateNetwork'),
      url: asString(args.url, 'url')
    });
  }
  return refreshAllFeedSubscriptions(createFeedFetcherDeps());
}
