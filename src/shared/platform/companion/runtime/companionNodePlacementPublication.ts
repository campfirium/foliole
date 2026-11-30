// The phone's counterpart of the desktop's dirty-node versioning before sync reads and writes.
import type { DbPort } from '../../../../../lib/core/sync/dbPort';
import { syncGroupLocalPublicationBlockReason } from '../../../../../lib/core/sync/syncGroupLocalAdoption';
import { publishNodePlacements } from '../../../../../lib/core/sync/unpublishedNodePlacements';
import { createCompanionUuid } from '../../companionUuid';

import { scheduleCompanionNodeVersionCollection } from './companionNodeHistory';
import { iosCompanionHostName } from './iosCompanionMutationState';

export async function publishCompanionNodePlacements(db: DbPort) {
  // A library waiting to be adopted, overwritten or restored must not author versions.
  if (await syncGroupLocalPublicationBlockReason(db)) return;
  const nodeIds = await publishNodePlacements(db, await iosCompanionHostName(db), createCompanionUuid);
  if (nodeIds.length) scheduleCompanionNodeVersionCollection(nodeIds);
}
