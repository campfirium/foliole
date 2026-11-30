import type { DbPort } from '../../../../../lib/core/sync/dbPort.js';
import { loadSyncGroupLocalAdoption } from '../../../../../lib/core/sync/syncGroupLocalAdoption.js';
import { SYNC_GROUP_OVERWRITE_PROGRESS_KEY, loadSyncGroupOverwriteProgress }
  from '../../../../../lib/core/sync/syncGroupOverwriteProgress.js';
import { markSyncGroupRestoreApplied } from '../../../../../lib/core/sync/syncGroupRestoreEvents.js';
import { SYNC_GROUP_ABANDONED_RESTORE_PROOF_SQL, SYNC_GROUP_RESTORE_SOURCE_DEVICE_SQL,
  SYNC_GROUP_RESTORE_SOURCE_REMOVALS_SQL, syncGroupRestoreSourceDeparted }
  from '../../../../../lib/core/sync/syncGroupRestoreSettlement.js';
import type { SyncGroupDevicePayload } from '../../../../../lib/platform/syncGroupContract.js';
import type { SyncGroupMemberStatePayload, SyncGroupRemovalDecisionPayload }
  from '../../../../../lib/platform/syncGroupMemberStateContract.js';
import type { SyncGroupRestoreState } from '../../../../../lib/platform/syncGroupRestoreContract.js';
import { isMobileSyncPlatform } from '../../../../../lib/platform/syncSchedulingPlatform.js';

/**
 * Settles a restore that can no longer arrive, so ordinary sync merges instead of waiting forever: its source
 * is a phone, which nothing can fetch a library from, or a computer that was removed or left. A half received
 * overwrite from a departed computer is given up too; ordinary sync fills in the rest.
 */
export async function settleUnreceivableCompanionSyncGroupRestore(
  db: DbPort, local: SyncGroupRestoreState | null, incoming: SyncGroupMemberStatePayload
) {
  if (!local || local.applied) return local;
  const { event } = local;
  const key = [event.group_id, event.source_device_identity_key];
  const known = await db.query<SyncGroupDevicePayload & Record<string, unknown>>(
    SYNC_GROUP_RESTORE_SOURCE_DEVICE_SQL, key);
  const source = known[0] ??
    incoming.devices.find((device) => device.device_identity_key === event.source_device_identity_key);
  if (source && isMobileSyncPlatform(source.platform)) {
    if (await loadSyncGroupOverwriteProgress(db)) return local;
  } else {
    // An adopting device receives from its provider, and the progress it keeps belongs to that.
    if (await loadSyncGroupLocalAdoption(db)) return local;
    const removals = await db.query<SyncGroupRemovalDecisionPayload & Record<string, unknown>>(
      SYNC_GROUP_RESTORE_SOURCE_REMOVALS_SQL, key);
    if (!syncGroupRestoreSourceDeparted(event, [...known, ...incoming.devices],
      [...removals, ...incoming.removals])) return local;
    await db.run('DELETE FROM sync_group_metadata WHERE key = ?', [SYNC_GROUP_OVERWRITE_PROGRESS_KEY]);
    await db.run(SYNC_GROUP_ABANDONED_RESTORE_PROOF_SQL, [event.group_id, event.restore_id]);
  }
  await markSyncGroupRestoreApplied(db, event);
  return { event, applied: true };
}
