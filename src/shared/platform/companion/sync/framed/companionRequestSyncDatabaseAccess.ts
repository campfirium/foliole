import type { DbPort } from '../../../../../../lib/core/sync/dbPort.js';
import type { RequestSyncDatabaseHost } from '../../../../../../lib/core/sync/requestSyncObjectEndpoint.js';
import { loadUnpublishedNodePlacements } from '../../../../../../lib/core/sync/unpublishedNodePlacements.js';
import { runCompanionSyncWriterTask } from '../../../companionSyncWriterQueue.js';
import { publishCompanionNodePlacements } from '../../runtime/companionNodePlacementPublication.js';
import type { getIosCompanionDatabaseOwner } from '../../runtime/iosCompanionDatabaseBootstrap.js';

async function hasUnpublished(db: DbPort) {
  return (await loadUnpublishedNodePlacements(db)).length > 0;
}

/** The sync host's database access: whatever it reads or writes against is versioned first. */
export function publishingCompanionSyncAccess(
  owner: ReturnType<typeof getIosCompanionDatabaseOwner>, checkLibrary: () => void
): Pick<RequestSyncDatabaseHost, 'readSnapshot' | 'write'> {
  const write: RequestSyncDatabaseHost['write'] = task => runCompanionSyncWriterTask(() => owner.runWriter(async db => {
    checkLibrary();
    if (await hasUnpublished(db)) await publishCompanionNodePlacements(db);
    return task(db);
  }, { kind: 'business' }));
  const readSnapshot: RequestSyncDatabaseHost['readSnapshot'] = async (read, signal) => {
    let unpublished = false;
    const result = await owner.readSnapshot(async db => {
      checkLibrary();
      unpublished = await hasUnpublished(db);
      return unpublished ? undefined : read(db);
    }, signal);
    if (!unpublished) return result!;
    // Every write publishes first, so an empty one is enough before reading again.
    await write(async () => {});
    return owner.readSnapshot(db => {
      checkLibrary();
      return read(db);
    }, signal);
  };
  return { readSnapshot, write };
}
