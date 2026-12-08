import {
  countUnreadFeedItems,
  type FeedItemFilter,
  type FeedItemListQuery,
  listFeedItems,
  listFeedSubscriptions,
  markFeedItemsRead,
  setFeedItemState
} from '../../lib/core/feed/feedStore.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { asBoolean, asString, asStringArray } from '../ipc/commandParsers.js';

import { addFeedSubscription, refreshAllFeedSubscriptions } from './feedFetcher.js';
import { readFeedItemWithLibraryMatch, saveFeedItemCommand } from './feedLibrarySaveCommand.js';
import { assertFeedPreviewEnabled, createFeedFetcherDeps, openFeedDatabase } from './feedRuntime.js';

const FEED_COMMANDS = new Set<string>([
  NATIVE_COMMANDS.addFeedSubscription,
  NATIVE_COMMANDS.countUnreadFeedItems,
  NATIVE_COMMANDS.getFeedItem,
  NATIVE_COMMANDS.listFeedItems,
  NATIVE_COMMANDS.listFeedSubscriptions,
  NATIVE_COMMANDS.markFeedItemsRead,
  NATIVE_COMMANDS.refreshFeedSubscriptions,
  NATIVE_COMMANDS.saveFeedItemToLibrary,
  NATIVE_COMMANDS.setFeedItemState
]);

const FILTERS = new Set<FeedItemFilter>(['all', 'ignored', 'saved', 'unread']);

function parseListQuery(args: Record<string, unknown>): FeedItemListQuery {
  const query: FeedItemListQuery = {};
  if (args.filter !== undefined) {
    const filter = asString(args.filter, 'filter') as FeedItemFilter;
    if (!FILTERS.has(filter)) throw new Error(`Unknown feed filter: ${filter}`);
    query.filter = filter;
  }
  if (args.keepIds !== undefined) query.keepIds = asStringArray(args.keepIds, 'keepIds');
  if (args.query !== undefined) query.query = asString(args.query, 'query');
  if (args.sourceId !== undefined) query.sourceId = asString(args.sourceId, 'sourceId');
  return query;
}

export function handleFeedCommand(command: string, args: Record<string, unknown>) {
  if (!FEED_COMMANDS.has(command)) return undefined;
  assertFeedPreviewEnabled();
  switch (command) {
    case NATIVE_COMMANDS.listFeedSubscriptions:
      return listFeedSubscriptions(openFeedDatabase());
    case NATIVE_COMMANDS.listFeedItems:
      return listFeedItems(openFeedDatabase(), parseListQuery(args));
    case NATIVE_COMMANDS.countUnreadFeedItems:
      return countUnreadFeedItems(openFeedDatabase());
    case NATIVE_COMMANDS.getFeedItem:
      return readFeedItemWithLibraryMatch(asString(args.itemId, 'itemId'));
    case NATIVE_COMMANDS.saveFeedItemToLibrary:
      return saveFeedItemCommand(asString(args.itemId, 'itemId'));
    case NATIVE_COMMANDS.setFeedItemState: {
      const field = asString(args.field, 'field');
      if (field !== 'read' && field !== 'ignored') throw new Error(`Unknown feed state field: ${field}`);
      return setFeedItemState(openFeedDatabase(), {
        field,
        itemIds: asStringArray(args.itemIds, 'itemIds'),
        value: asBoolean(args.value, 'value')
      });
    }
    case NATIVE_COMMANDS.markFeedItemsRead: {
      const query = parseListQuery(args);
      delete query.keepIds;
      return markFeedItemsRead(openFeedDatabase(), query);
    }
    case NATIVE_COMMANDS.addFeedSubscription:
      return addFeedSubscription(createFeedFetcherDeps(), {
        allowPrivateNetwork: args.allowPrivateNetwork === undefined ? false : asBoolean(args.allowPrivateNetwork, 'allowPrivateNetwork'),
        url: asString(args.url, 'url')
      });
    default:
      return refreshAllFeedSubscriptions(createFeedFetcherDeps());
  }
}
