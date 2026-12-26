import { findWebLinkLibraryTopic, planWebLinkTopicRestore, type WebLinkLibraryMatch } from '../../lib/core/import/webLinkLibraryMatch.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { runWithDatabaseConnectionOwner } from '../database/connection.js';
import { loadOrCreateDesktopHostName } from '../database/hostProfile.js';
import { restoreNodesWithParents } from '../database/nodeTrashTransitions.js';
import { enqueueCoalescedWorkspaceSearchInvalidation } from '../database/searchIndexInvalidationCoalescer.js';
import { openFeedDatabase } from '../feed/feedRuntime.js';
import { notifyWorkspaceContentChanged } from '../ipc/workspaceContentChangedEvents.js';
import { scheduleMirrorSync } from '../mirror/mirrorSyncScheduler.js';

export interface WebLinkExistingTopic {
  nodeId: string;
  restored: boolean;
}

/** The Topic already holding a page, left where it is even when that is the trash. */
export function peekWebLinkLibraryTopic(url: string): Promise<WebLinkLibraryMatch | null> {
  return runWithDatabaseConnectionOwner(() => findWebLinkLibraryTopic(createBetterSqliteDbPort(openFeedDatabase()), url));
}

/**
 * The Topic already holding a page, brought back from the trash with what was deleted together with it when it was there. The feed store is
 * attached on this connection, so saved feed posts count too.
 */
export function openWebLinkLibraryTopic(url: string): Promise<WebLinkExistingTopic | null> {
  return runWithDatabaseConnectionOwner(async () => {
    const db = createBetterSqliteDbPort(openFeedDatabase());
    const match = await findWebLinkLibraryTopic(db, url);
    if (!match) return null;
    if (!match.deleted) return { nodeId: match.nodeId, restored: false };
    const nodeIds = await planWebLinkTopicRestore(db, match.nodeId, loadOrCreateDesktopHostName());
    if (!nodeIds) return null;
    // The same restore as the Trash: what was deleted with the Topic returns too, and its reading slot is taken again.
    const { readingNodeIds, restoredNodeIds } = restoreNodesWithParents({ nodeIds });
    if (!restoredNodeIds.includes(match.nodeId)) return null;
    enqueueCoalescedWorkspaceSearchInvalidation(restoredNodeIds);
    scheduleMirrorSync(restoredNodeIds);
    notifyWorkspaceContentChanged(null, { workspaceScope: { kind: 'nodes', nodeIds: restoredNodeIds, structure: true,
      ...(readingNodeIds?.length ? { readingNodeIds } : {}) } });
    return { nodeId: match.nodeId, restored: true };
  });
}
