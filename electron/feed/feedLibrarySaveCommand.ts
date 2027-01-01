import { readFeedItemScrollRatio } from '../../lib/core/feed/feedItemProgress.js';
import { findReadwiseTopicForUrl, formatFeedTopicContent, saveFeedItemToLibrary } from '../../lib/core/feed/feedLibrarySave.js';
import { findFeedItemIdByTopicNodeId, getFeedItem, getFeedSubscription } from '../../lib/core/feed/feedStore.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { enqueueCoalescedWorkspaceSearchInvalidation } from '../database/searchIndexInvalidationCoalescer.js';
import { appendMainProcessDiagnosticLog } from '../diagnostics/mainProcessDiagnostics.js';
import { ImageLocalizationContext } from '../import/imageLocalizationContext.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

import { localizeSavedFeedTopicImages } from './feedImageLocalization.js';
import { openFeedDatabase } from './feedRuntime.js';

const IMAGE_LOCALIZATION_BUDGET_MS = 30_000;

/** A post plus the Readwise import of the same article, when one is already in the library. */
export async function readFeedItemWithLibraryMatch(itemId: string) {
  const sqlite = openFeedDatabase();
  const item = getFeedItem(sqlite, itemId);
  if (!item) return null;
  const readwiseNodeId = item.libraryState === 'none'
    ? await findReadwiseTopicForUrl(createBetterSqliteDbPort(sqlite), item.url)
    : null;
  const subscription = getFeedSubscription(sqlite, item.sourceId);
  return {
    ...item,
    autoFullText: subscription !== null && subscription.autoFullText && !subscription.autoFullTextPaused,
    fetchedHere: subscription !== null,
    readwiseNodeId,
    scrollRatio: readFeedItemScrollRatio(sqlite, itemId)
  };
}

export async function readFeedItemByTopic(topicNodeId: string) {
  const itemId = findFeedItemIdByTopicNodeId(openFeedDatabase(), topicNodeId);
  return itemId ? readFeedItemWithLibraryMatch(itemId) : null;
}

/** Saves a post into the Inbox; images are stored locally the way a Readwise article import stores them, unless `textOnly`. */
export async function saveFeedItemCommand(itemId: string, options: { textOnly?: boolean } = {}) {
  const sqlite = openFeedDatabase();
  const item = getFeedItem(sqlite, itemId);
  if (!item) throw new Error('feed_item_missing');
  const port = createBetterSqliteDbPort(sqlite);
  const needsBody = item.libraryState === 'none' && !(await findReadwiseTopicForUrl(port, item.url));
  // An annotation waits on this save, so it stores the text alone and keeps image links remote.
  const localized = needsBody && !options.textOnly
    ? await new ImageLocalizationContext({ deadlineAt: Date.now() + IMAGE_LOCALIZATION_BUDGET_MS })
      .localizeMarkdown(formatFeedTopicContent(item))
    : null;
  const result = await saveFeedItemToLibrary(port, {
    hostName: loadOrCreateDesktopHostName(),
    item,
    ...(localized ? { localizedBody: {
      content: localized.text,
      imageSources: localized.imageSources,
      resourceReferences: localized.resourceReferences
    } } : {})
  });
  if (result.status === 'created' || result.status === 'restored') {
    enqueueCoalescedWorkspaceSearchInvalidation([result.nodeId]);
    scheduleMirrorSync([result.nodeId]);
    notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: [result.nodeId], structure: true } });
    if (options.textOnly && result.status === 'created') {
      // After the text is saved the images follow on their own; a failure leaves their remote links in place.
      void localizeSavedFeedTopicImages(result.nodeId).catch((error: unknown) => {
        appendMainProcessDiagnosticLog('feed_image_localization_failed', { message: error instanceof Error ? error.message : String(error) });
      });
    }
  }
  return result;
}
