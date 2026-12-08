import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { FeedItemListArgs } from '../../../../lib/platform/nativeFeedContract';
import { getRuntimeInvoke } from '../runtimeInvoke';

type Invoke = NonNullable<ReturnType<typeof getRuntimeInvoke>>;

/** Feed subscriptions exist only on the desktop fetcher; other hosts get null. */
export function getFeedRepository() {
  const invoke = getRuntimeInvoke();
  return invoke ? createRuntimeFeedRepository(invoke) : null;
}

export type FeedRepository = ReturnType<typeof createRuntimeFeedRepository>;

function createRuntimeFeedRepository(invoke: Invoke) {
  return {
    listSubscriptions: () => invoke(NATIVE_COMMANDS.listFeedSubscriptions),
    listItems: (query: FeedItemListArgs = {}) => invoke(NATIVE_COMMANDS.listFeedItems, query),
    countUnread: () => invoke(NATIVE_COMMANDS.countUnreadFeedItems),
    setState: (field: 'read' | 'ignored', itemIds: string[], value: boolean) =>
      invoke(NATIVE_COMMANDS.setFeedItemState, { field, itemIds, value }),
    markAllRead: (query: Omit<FeedItemListArgs, 'keepIds'>) => invoke(NATIVE_COMMANDS.markFeedItemsRead, query),
    getItem: (itemId: string) => invoke(NATIVE_COMMANDS.getFeedItem, { itemId }),
    saveToLibrary: (itemId: string) => invoke(NATIVE_COMMANDS.saveFeedItemToLibrary, { itemId }),
    addSubscription: (url: string, allowPrivateNetwork: boolean) =>
      invoke(NATIVE_COMMANDS.addFeedSubscription, { allowPrivateNetwork, url }),
    refreshAll: () => invoke(NATIVE_COMMANDS.refreshFeedSubscriptions)
  };
}
