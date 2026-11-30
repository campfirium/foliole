import type { SyncGroupDevicePayload } from '../../platform/syncGroupContract.js';
import type { SyncGroupRemovalDecisionPayload } from '../../platform/syncGroupMemberStateContract.js';
import type { SyncGroupRestoreEvent } from '../../platform/syncGroupRestoreContract.js';

type Device = Pick<SyncGroupDevicePayload, 'device_identity_key' | 'state' | 'left_at'>;
type Removal = Pick<SyncGroupRemovalDecisionPayload,
  'decision_id' | 'target_device_identity_key' | 'created_at' | 'superseded_at'>;

export const SYNC_GROUP_RESTORE_SOURCE_DEVICE_SQL = `SELECT device_identity_key, platform, state, left_at
  FROM sync_group_devices WHERE group_id = ? AND device_identity_key = ?`;
export const SYNC_GROUP_RESTORE_SOURCE_REMOVALS_SQL = `SELECT decision_id, target_device_identity_key,
  created_at, superseded_at FROM sync_group_removal_decisions
  WHERE group_id = ? AND target_device_identity_key = ?`;

/**
 * Members that received the restore went on under its id. A device that gives up on it never cleared what it knew
 * of their earlier libraries, and would refuse them. Parameters: group id, restore id.
 */
export const SYNC_GROUP_ABANDONED_RESTORE_PROOF_SQL = `DELETE FROM node_version_device_revisions
  WHERE group_id = ? AND NOT EXISTS (SELECT 1 FROM node_version_local_proof_state
    WHERE singleton_id = 1 AND library_epoch = ?)`;

/**
 * Whether the member that published a restore has since been removed or left, so nothing can provide it any more.
 * Records from before the restore belong to an earlier membership: the source joined again by publishing it.
 * Both what this device holds and what the peer reports count, because a waiting device does not merge either.
 */
export function syncGroupRestoreSourceDeparted(event: SyncGroupRestoreEvent,
  devices: readonly Device[], removals: readonly Removal[]) {
  const source = event.source_device_identity_key;
  const superseded = new Set(removals.filter(removal => removal.superseded_at).map(removal => removal.decision_id));
  return removals.some(removal => removal.target_device_identity_key === source &&
      !superseded.has(removal.decision_id) && removal.created_at >= event.restored_at) ||
    devices.some(device => device.device_identity_key === source && device.state === 'left' &&
      (device.left_at ?? '') >= event.restored_at);
}

/** A slow clock must not date a source's departure before the restore it follows. */
export function dateAfterSyncGroupRestore(at: string, restoredAt: string | undefined) {
  return restoredAt && restoredAt >= at ? new Date(Date.parse(restoredAt) + 1).toISOString() : at;
}
