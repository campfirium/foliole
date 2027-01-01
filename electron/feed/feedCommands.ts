import { saveFeedItemProgress } from '../../lib/core/feed/feedItemProgress.js';
import {
  countFeedItemsBySource,
  countUnreadFeedItems,
  type FeedItemFilter,
  type FeedItemListQuery,
  listFeedItems,
  listFeedSubscriptions,
  markFeedItemsRead,
  setFeedItemsRead
} from '../../lib/core/feed/feedStore.js';
import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';
import { asBoolean, asString, asStringArray } from '../ipc/commandParsers.js';

import { addFeedSubscription, FeedWebPageError } from './feedFetcher.js';
import { readFeedItemByTopic, readFeedItemWithLibraryMatch, saveFeedItemCommand } from './feedLibrarySaveCommand.js';
import { handleFeedManagementCommand, isFeedManagementCommand } from './feedManagementCommands.js';
import {
  createFeedFetcherDeps,
  openFeedDatabase,
  requestFeedItemFullText,
  assertFeedEnabledWhenFree,
  rescheduleFeedFetching,
  runFeedFetchExclusive
} from './feedRuntime.js';

const FEED_COMMANDS = new Set<string>([
  NATIVE_COMMANDS.addFeedSubscription,
  NATIVE_COMMANDS.countFeedItemsBySource,
  NATIVE_COMMANDS.countUnreadFeedItems,
  NATIVE_COMMANDS.fetchFeedItemFullText,
  NATIVE_COMMANDS.getFeedItem,
  NATIVE_COMMANDS.listFeedItems,
  NATIVE_COMMANDS.listFeedSubscriptions,
  NATIVE_COMMANDS.markFeedItemsRead,
  NATIVE_COMMANDS.saveFeedItemProgress,
  NATIVE_COMMANDS.saveFeedItemToLibrary,
  NATIVE_COMMANDS.setFeedItemState
]);

const FILTERS = new Set<FeedItemFilter>(['all', 'saved', 'unread']);

function parseListQuery(args: Record<string, unknown>): FeedItemListQuery {
  const query: FeedItemListQuery = {};
  if (args.filter !== undefined) {
    const filter = asString(args.filter, 'filter') as FeedItemFilter;
    if (!FILTERS.has(filter)) throw new Error(`Unknown feed filter: ${filter}`);
    query.filter = filter;
  }
  if (args.order !== undefined) {
    if (args.order !== 'asc' && args.order !== 'desc') throw new Error(`Unknown feed order: ${String(args.order)}`);
    query.order = args.order;
  }
  if (args.keepIds !== undefined) query.keepIds = asStringArray(args.keepIds, 'keepIds');
  if (args.limit !== undefined) {
    if (typeof args.limit !== 'number' || !Number.isInteger(args.limit) || args.limit < 1) throw new Error('limit must be a positive integer');
    query.limit = args.limit;
  }
  if (args.through !== undefined) query.through = asString(args.through, 'through');
  if (args.after !== undefined) query.after = asString(args.after, 'after');
  if (args.query !== undefined) query.query = asString(args.query, 'query');
  if (args.sourceId !== undefined) query.sourceId = asString(args.sourceId, 'sourceId');
  if (args.groupName !== undefined) query.groupName = asString(args.groupName, 'groupName');
  return query;
}

export function handleFeedCommand(command: string, args: Record<string, unknown>, owner?: import('electron').WebContents) {
  if (isFeedManagementCommand(command)) {
    return handleFeedManagementCommand(command, args ?? {}, owner);
  }
  if (!FEED_COMMANDS.has(command)) return undefined;
  switch (command) {
    case NATIVE_COMMANDS.listFeedSubscriptions:
      return listFeedSubscriptions(openFeedDatabase());
    case NATIVE_COMMANDS.listFeedItems:
      return listFeedItems(openFeedDatabase(), parseListQuery(args));
    case NATIVE_COMMANDS.countFeedItemsBySource:
      return countFeedItemsBySource(openFeedDatabase());
    case NATIVE_COMMANDS.countUnreadFeedItems:
      return countUnreadFeedItems(openFeedDatabase());
    case NATIVE_COMMANDS.getFeedItem:
      return args.topicNodeId === undefined
        ? readFeedItemWithLibraryMatch(asString(args.itemId, 'itemId'))
        : readFeedItemByTopic(asString(args.topicNodeId, 'topicNodeId'));
    case NATIVE_COMMANDS.fetchFeedItemFullText: {
      const itemId = asString(args.itemId, 'itemId');
      return assertFeedEnabledWhenFree().then(() => requestFeedItemFullText(itemId, true));
    }
    case NATIVE_COMMANDS.saveFeedItemToLibrary:
      return saveFeedItemCommand(asString(args.itemId, 'itemId'), { textOnly: args.textOnly !== undefined && asBoolean(args.textOnly, 'textOnly') });
    case NATIVE_COMMANDS.setFeedItemState: {
      return setFeedItemsRead(openFeedDatabase(), {
        itemIds: asStringArray(args.itemIds, 'itemIds'),
        value: asBoolean(args.value, 'value')
      });
    }
    case NATIVE_COMMANDS.saveFeedItemProgress: {
      const input: { itemId: string; opened?: boolean; scrollRatio?: number } = { itemId: asString(args.itemId, 'itemId') };
      if (args.opened !== undefined) input.opened = asBoolean(args.opened, 'opened');
      if (args.scrollRatio !== undefined) {
        if (typeof args.scrollRatio !== 'number' || !Number.isFinite(args.scrollRatio)) throw new Error('scrollRatio must be a number');
        input.scrollRatio = args.scrollRatio;
      }
      return saveFeedItemProgress(openFeedDatabase(), input);
    }
    case NATIVE_COMMANDS.markFeedItemsRead: {
      const query = parseListQuery(args);
      delete query.keepIds;
      delete query.limit;
      return markFeedItemsRead(openFeedDatabase(), query);
    }
    default: {
      const input = {
        groupName: typeof args.groupName === 'string' ? args.groupName : null,
        url: asString(args.url, 'url')
      };
      return assertFeedEnabledWhenFree()
        .then(() => runFeedFetchExclusive(() => addFeedSubscription(createFeedFetcherDeps(), input)))
        .catch((error: unknown) => {
          if (error instanceof FeedWebPageError) return { webPage: error.webPage };
          throw error;
        })
        .finally(rescheduleFeedFetching);
    }
  }
}
