import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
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
    listItems: () => invoke(NATIVE_COMMANDS.listFeedItems, {}),
    getItem: (itemId: string) => invoke(NATIVE_COMMANDS.getFeedItem, { itemId }),
    addSubscription: (url: string, allowPrivateNetwork: boolean) =>
      invoke(NATIVE_COMMANDS.addFeedSubscription, { allowPrivateNetwork, url }),
    refreshAll: () => invoke(NATIVE_COMMANDS.refreshFeedSubscriptions)
  };
}
