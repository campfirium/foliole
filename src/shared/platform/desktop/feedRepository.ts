import type { FeedFetchSettings } from '../../../../lib/core/feed/feedSchedule';
import type { FeedSubscriptionPatch } from '../../../../lib/core/feed/feedSubscriptions';
import type { OpmlFeedEntry } from '../../../../lib/core/feed/opml';
import { NATIVE_COMMANDS } from '../../../../lib/platform/nativeCommands';
import type { CloudFetchingAction, CloudFetchingProgressEvent, CloudFetchingResponse, CloudFetchingSettingsInput, FeedItemListArgs } from '../../../../lib/platform/nativeFeedContract';
import { getElectronAPI } from '../electronApi';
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
    listRemoteSources: () => invoke(NATIVE_COMMANDS.listFeedRemoteSources),
    requestHandoff: (sourceId: string) => invoke(NATIVE_COMMANDS.requestFeedHandoff, { sourceId }),
    requestHandoffAll: (fetcherDeviceKey?: string) =>
      invoke(NATIVE_COMMANDS.requestFeedHandoff, fetcherDeviceKey ? { all: true, fetcherDeviceKey } : { all: true }),
    listItems: (query: FeedItemListArgs = {}) => invoke(NATIVE_COMMANDS.listFeedItems, query),
    countItems: () => invoke(NATIVE_COMMANDS.countFeedItemsBySource),
    countUnread: () => invoke(NATIVE_COMMANDS.countUnreadFeedItems),
    setRead: (itemIds: string[], value: boolean) =>
      invoke(NATIVE_COMMANDS.setFeedItemState, { itemIds, value }),
    saveProgress: (itemId: string, progress: { opened?: boolean; scrollRatio?: number }) =>
      invoke(NATIVE_COMMANDS.saveFeedItemProgress, { itemId, ...progress }),
    markAllRead: (query: Omit<FeedItemListArgs, 'keepIds'>) => invoke(NATIVE_COMMANDS.markFeedItemsRead, query),
    getItem: (itemId: string) => invoke(NATIVE_COMMANDS.getFeedItem, { itemId }),
    getItemByTopic: (topicNodeId: string) => invoke(NATIVE_COMMANDS.getFeedItem, { topicNodeId }),
    /** `textOnly` saves the text at once and keeps image links remote, for a save that an annotation waits on. */
    saveToLibrary: (itemId: string, options: { textOnly?: boolean } = {}) =>
      invoke(NATIVE_COMMANDS.saveFeedItemToLibrary, { itemId, ...(options.textOnly ? { textOnly: true } : {}) }),
    fetchFullText: (itemId: string) => invoke(NATIVE_COMMANDS.fetchFeedItemFullText, { itemId }),
    addSubscription: (url: string) =>
      invoke(NATIVE_COMMANDS.addFeedSubscription, { url }),
    refreshAll: () => invoke(NATIVE_COMMANDS.refreshFeedSubscriptions, undefined),
    refreshSources: (sourceIds: string[]) => invoke(NATIVE_COMMANDS.refreshFeedSubscriptions, { sourceIds }),
    importSubscriptions: (entries: OpmlFeedEntry[]) => invoke(NATIVE_COMMANDS.importFeedSubscriptions, { entries }),
    exportSubscriptions: () => invoke(NATIVE_COMMANDS.exportFeedSubscriptions),
    updateSubscription: (id: string, patch: FeedSubscriptionPatch) => invoke(NATIVE_COMMANDS.updateFeedSubscription, { id, patch }),
    removeSubscription: (id: string) => invoke(NATIVE_COMMANDS.removeFeedSubscription, { id }),
    dismissGaps: (id: string) => invoke(NATIVE_COMMANDS.dismissFeedGaps, { id }),
    loadFetchSettings: () => invoke(NATIVE_COMMANDS.loadFeedFetchSettings),
    saveFetchSettings: (settings: FeedFetchSettings) => invoke(NATIVE_COMMANDS.saveFeedFetchSettings, settings),
    loadCloudFetchingSettings: () => invoke(NATIVE_COMMANDS.loadCloudFetchingSettings),
    saveCloudFetchingSettings: (settings: CloudFetchingSettingsInput) => invoke(NATIVE_COMMANDS.saveCloudFetchingSettings, settings),
    startCloudFetchingDeploy: (action: CloudFetchingAction) => invoke(NATIVE_COMMANDS.startCloudFetchingDeploy, { action }),
    respondCloudFetchingDeploy: (response: CloudFetchingResponse) => invoke(NATIVE_COMMANDS.respondCloudFetchingDeploy, response),
    cancelCloudFetchingDeploy: () => invoke(NATIVE_COMMANDS.cancelCloudFetchingDeploy),
    onCloudFetchingDeployProgress: (handler: (event: CloudFetchingProgressEvent) => void) =>
      getElectronAPI()?.onCloudFetchingDeployProgress?.(handler) ?? (() => undefined),
    syncCloudFetching: () => invoke(NATIVE_COMMANDS.syncCloudFetching)
  };
}
