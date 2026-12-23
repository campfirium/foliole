import { readDailyFlow } from '../../../../../../lib/core/flow/dailyFlowStorage.js';
import { DIVE_TARGET_KEY_PREFIX } from '../../../../../../lib/core/nodes/diveTarget.js';
import type { RequestSyncDatabaseHost } from '../../../../../../lib/core/sync/requestSyncObjectEndpoint.js';
import { runCompanionSyncWriterTask } from '../../../companionSyncWriterQueue.js';
import { registerCompanionSyncAppliedRefresh, updateCommittedCompanionWorkspace } from '../../companionWorkspaceSnapshotStore.js';
import { getCompanionReadingScope } from '../../reading/companionReadingScope.js';
import { refreshCompanionDailyFlowAfterSync } from '../../runtime/companionDailyFlow.js';
import { publishCompanionDiveTargetsChanged } from '../../runtime/companionDiveTargetChanges.js';
import { isCompanionFeedObjectShown, publishCompanionFeedReceived } from '../../runtime/companionFeedChanges.js';
import { publishCompanionForegroundTimeChanged } from '../../runtime/companionForegroundTimeChanges.js';
import { companionFramedFileOwner } from '../../runtime/companionFramedPayloadBudget.js';
import { getIosCompanionDatabaseOwner } from '../../runtime/iosCompanionDatabaseBootstrap.js';
import { iosCompanionHostName } from '../../runtime/iosCompanionMutationState.js';
import { publishCompanionReadingResumeApplied } from '../companionSyncApplied.js';

import { currentCompanionFramedSyncFiles } from './companionFramedSyncFiles.js';
import { publishingCompanionSyncAccess } from './companionRequestSyncDatabaseAccess.js';

/** The owner serializes writes while its independent readonly connection produces request files. */
export async function currentCompanionRequestSyncDatabaseHost(
  objectApplied: RequestSyncDatabaseHost['objectApplied'] = () => undefined
) {
  const owner = getIosCompanionDatabaseOwner();
  const session = getCompanionReadingScope();
  const databasePath = owner.databasePath;
  const generation = companionFramedFileOwner(owner).generation_id;
  const files = await currentCompanionFramedSyncFiles();
  const checkLibrary = () => {
    if (owner !== getIosCompanionDatabaseOwner() || owner.databasePath !== databasePath ||
        generation !== companionFramedFileOwner(owner).generation_id) throw new Error('request_sync_library_changed');
  };
  let deferNodePriorities = false;
  const host: RequestSyncDatabaseHost = {
    databaseRoundCompleted: async () => {
      const current = await host.write(async db => await refreshCompanionDailyFlowAfterSync(db)
        ? (await readDailyFlow(db))?.session.currentNodeId : undefined);
      if (current) registerCompanionSyncAppliedRefresh({ kind: 'nodes', nodeIds: [current] });
    },
    enqueueSearchInvalidations: false,
    refreshNodeIndex: async (db, scope) => {
      if (session === getCompanionReadingScope()) {
        await updateCommittedCompanionWorkspace(scope, db, deferNodePriorities);
      }
    },
    objectApplied: async object => {
      if (session !== getCompanionReadingScope()) return;
      registerCompanionSyncAppliedRefresh(object.workspaceScope);
      if (object.objectType === 'node_reading_resume') publishCompanionReadingResumeApplied(object.globalId);
      if (isCompanionFeedObjectShown(object.objectType)) publishCompanionFeedReceived();
      if (object.objectType === 'foreground_source') publishCompanionForegroundTimeChanged();
      if (object.objectType === 'setting' && object.globalId.includes(DIVE_TARGET_KEY_PREFIX)) publishCompanionDiveTargetsChanged();
      await objectApplied?.(object);
    },
    objectOptions: async db => ({ hostName: await iosCompanionHostName(db) }),
    files,
    ...publishingCompanionSyncAccess(owner, checkLibrary)
  };
  async function withDeferredNodePriorities<T>(run: () => Promise<T>) {
    deferNodePriorities = true;
    try { return await run(); }
    finally {
      deferNodePriorities = false;
      // A cancelled or failed round may already have committed some batches.
      await runCompanionSyncWriterTask(async () => {
        if (session !== getCompanionReadingScope()) return;
        await owner.runWriter(async db => {
          if (session === getCompanionReadingScope()) {
            await updateCommittedCompanionWorkspace({ kind: 'nodes', nodeIds: [] }, db);
          }
        }, { kind: 'derived' });
      });
    }
  }

  // Identifies this opened library; a reset or replaced library opens a new generation.
  const libraryGeneration = `${databasePath}\u0000${generation}`;
  return { ...host, libraryGeneration, withDeferredNodePriorities };
}
