import { NATIVE_COMMANDS } from '../../lib/platform/nativeCommands.js';

export const NATIVE_FEED_COMMAND_REGISTRY = [
  { command: NATIVE_COMMANDS.listFeedSubscriptions, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.listFeedRemoteSources, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.requestFeedHandoff, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.listFeedItems, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.getFeedItem, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.countFeedItemsBySource, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.countUnreadFeedItems, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.setFeedItemState, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.saveFeedItemProgress, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.markFeedItemsRead, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.saveFeedItemToLibrary, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.fetchFeedItemFullText, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.addFeedSubscription, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.refreshFeedSubscriptions, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.importFeedSubscriptions, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.exportFeedSubscriptions, route: 'storage', capability: 'filesystemWrite' },
  { command: NATIVE_COMMANDS.updateFeedSubscription, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.removeFeedSubscription, route: 'storage', capability: 'destructiveMutation' },
  { command: NATIVE_COMMANDS.dismissFeedGaps, route: 'storage', capability: 'dataMutation' },
  { command: NATIVE_COMMANDS.loadFeedFetchSettings, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.saveFeedFetchSettings, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.loadFeedBufferSettings, route: 'storage', capability: 'read' },
  { command: NATIVE_COMMANDS.saveFeedBufferSettings, route: 'storage', capability: 'settingsMutation' },
  { command: NATIVE_COMMANDS.syncFeedBuffer, route: 'storage', capability: 'dataMutation' }
] as const;
