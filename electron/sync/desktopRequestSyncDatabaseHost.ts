import { isFeedSyncObjectType } from '../../lib/core/feed/feedSyncPayloads.js';
import { readDailyFlow } from '../../lib/core/flow/dailyFlowStorage.js';
import type { DbPort } from '../../lib/core/sync/dbPort.js';
import type { RequestSyncDatabaseHost } from '../../lib/core/sync/requestSyncObjectEndpoint.js';
import { syncGroupLocalPublicationBlockReason } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { libraryScopeForDatabasePath } from '../database/attachmentResourceDescription.js';
import { createBetterSqliteDbPort } from '../database/betterSqliteDbPort.js';
import { openDatabaseConnection, resolveDatabasePath, runWithDatabaseConnectionOwner } from '../database/connection.js';
import { refreshDesktopDailyFlowMembership } from '../database/dailyFlow.js';
import { materializeDesktopSettingRecord, readDesktopHostName } from '../database/desktopSettingMaterializer.js';
import { flushDirtyNodeSyncVersions, hasPendingNodeSyncVersions } from '../database/nodeSyncVersions.js';
import { withRequestSyncReadonlySnapshot } from '../database/requestSyncReadonlySnapshot.js';
import { scheduleFeedHandoffProcessing } from '../feed/feedRuntime.js';
import { notifyRuntimeStateChanged } from '../ipc/runtimeStateChangedEvents.js';

import type { RequestDatabaseTiming } from './companionLanRequestTiming.js';
import { createDesktopRequestSyncFiles } from './desktopRequestSyncFiles.js';
import { reportDesktopSyncGroupObjectCommitted } from './desktopSyncGroupCursorCommit.js';
import { notifyDesktopSyncGroupOverviewChanged } from './desktopSyncGroupOverviewNotifier.js';
import { notifyWorkspaceSyncApplied } from './workspaceSyncAppliedEvents.js';

let feedNotifyTimer: ReturnType<typeof setTimeout> | null = null;

/** A sync round can bring thousands of posts; the Feed view refreshes once after a short quiet spell. */
function notifyFeedSyncApplied() {
  if (feedNotifyTimer) return;
  feedNotifyTimer = setTimeout(() => {
    feedNotifyTimer = null;
    notifyRuntimeStateChanged('feed');
  }, 300);
}

export function createDesktopRequestSyncDatabaseHost(databasePath: string, sourceSession?: string,
  onInboundCommitted?: () => void, timing?: RequestDatabaseTiming): RequestSyncDatabaseHost {
  let owner: ReturnType<typeof openDatabaseConnection> | undefined;
  const checkOwner = (connection: ReturnType<typeof openDatabaseConnection>) => {
    if (connection.dbPath !== databasePath || (owner && owner !== connection)) {
      throw new Error('request_sync_library_changed');
    }
    owner ??= connection;
  };
  const files = createDesktopRequestSyncFiles(databasePath);
  const host: RequestSyncDatabaseHost = {
    unsyncedRecordChanged: notifyDesktopSyncGroupOverviewChanged,
    databaseRoundCompleted: async () => {
      const current = await host.write(async db => await refreshDesktopDailyFlowMembership(db)
        ? (await readDailyFlow(db))?.session.currentNodeId : undefined);
      if (current) notifyWorkspaceSyncApplied({ workspaceScope: { kind: 'nodes', nodeIds: [current] },
        libraryScope: libraryScopeForDatabasePath(databasePath), appliedNodeIds: [],
        appliedObjectIds: ['local-daily-flow'], appliedReviewOpIds: [] }, sourceSession);
    },
    objectOptions: async db => {
      const hostName = await readDesktopHostName(db);
      return { ...(hostName ? { hostName } : {}), onPayloadAppliedInTransaction: materializeDesktopSettingRecord };
    },
    objectApplied: async object => {
      if (isFeedSyncObjectType(object.objectType)) {
        if (object.objectType === 'feed_handoff') scheduleFeedHandoffProcessing();
        notifyFeedSyncApplied();
        await reportDesktopSyncGroupObjectCommitted(object);
        onInboundCommitted?.();
        return;
      }
      const resumeChanged = object.objectType === 'node_reading_resume' &&
        (object.workspaceScope.kind === 'full' || object.workspaceScope.nodeIds.includes(object.globalId));
      notifyWorkspaceSyncApplied({
        workspaceScope: object.workspaceScope, libraryScope: libraryScopeForDatabasePath(databasePath),
        appliedNodeIds: object.objectType === 'node' ? [object.globalId] : [],
        appliedObjectIds: [resumeChanged ? `node_reading_resume:${object.globalId}` : object.globalId],
        appliedReviewOpIds: [] }, sourceSession);
      await reportDesktopSyncGroupObjectCommitted(object);
      onInboundCommitted?.();
    },
    files,
    readSnapshot: async (read, signal) => {
      signal?.throwIfAborted();
      if (resolveDatabasePath() !== databasePath) throw new Error('request_sync_library_changed');
      const preparedAt = performance.now();
      try { await prepareDesktopSyncRead(databasePath, checkOwner); }
      finally { timing?.('read_prepare', performance.now() - preparedAt); }
      const snapshotAt = performance.now();
      try { return await withRequestSyncReadonlySnapshot(databasePath, read, signal); }
      finally { timing?.('read_snapshot', performance.now() - snapshotAt); }
    },
    write: write => withPreparedDesktopSyncConnection(databasePath, write, timing, checkOwner)
  };
  return host;
}

function prepareDesktopSyncRead(databasePath: string, checkOwner: (connection: ReturnType<typeof openDatabaseConnection>) => void) {
  return runWithDatabaseConnectionOwner(() => {
    const connection = openDatabaseConnection();
    checkOwner(connection);
    if (connection.dbPath !== databasePath) throw new Error('request_sync_library_changed');
    // BEGIN IMMEDIATE also locks the attached search database, even when no rows need preparing.
    if (!hasPendingNodeSyncVersions(connection.driver)) return;
    return withPreparedDesktopSyncConnection(databasePath, async () => {});
  });
}

function withPreparedDesktopSyncConnection<T>(databasePath: string, execute: (db: DbPort) => Promise<T>,
  timing?: RequestDatabaseTiming, checkOwner?: (connection: ReturnType<typeof openDatabaseConnection>) => void) {
  const queuedAt = performance.now();
  return runWithDatabaseConnectionOwner(async () => {
    const acquiredAt = performance.now();
    timing?.('write_owner_wait', acquiredAt - queuedAt);
    try {
      const connection = openDatabaseConnection();
      checkOwner?.(connection);
      if (connection.dbPath !== databasePath) throw new Error('request_sync_library_changed');
      // Reserve only databases actually written; the attached search index has its own worker.
      const db = createBetterSqliteDbPort(connection.sqlite, {
        name: 'desktop-request-sync', transactionMode: 'deferred'
      });
      return await db.transaction(async tx => {
        if (!await syncGroupLocalPublicationBlockReason(tx)) flushDirtyNodeSyncVersions();
        return execute(tx);
      });
    } finally { timing?.('write_owner_held', performance.now() - acquiredAt); }
  });
}
