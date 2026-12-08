import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_FEED_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.listFeedSubscriptions, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.listFeedItems, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.getFeedItem, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.countUnreadFeedItems, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.setFeedItemState, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.markFeedItemsRead, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.saveFeedItemToLibrary, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.addFeedSubscription, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.refreshFeedSubscriptions, route: 'storage', capability: 'dataMutation' }
] as const;
