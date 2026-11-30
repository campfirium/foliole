import type { SyncGroupMemberStatePayload } from '../../platform/syncGroupMemberStateContract.js';

/**
 * A member that published a restore from its own library goes on under that restore's id. Only its newest
 * restore on record explains a new epoch, so a library from before it stays refused. The whole row goes:
 * what it said about the old library does not carry over.
 */
export function restoredPeerEpochStatement(incoming: SyncGroupMemberStatePayload) {
  const { group_id: group, sender_device_identity_key: sender, library_epoch: epoch } = incoming;
  return {
    sql: `DELETE FROM node_version_device_revisions
      WHERE group_id = ? AND device_identity_key = ? AND library_epoch <> ?
        AND EXISTS (SELECT 1 FROM sync_group_restore_events restored
          WHERE restored.group_id = ? AND restored.source_device_identity_key = ? AND restored.restore_id = ?
            AND NOT EXISTS (SELECT 1 FROM sync_group_restore_events newer
              WHERE newer.group_id = restored.group_id
                AND newer.source_device_identity_key = restored.source_device_identity_key
                AND newer.restored_at > restored.restored_at))`,
    params: [group, sender, epoch, group, sender, epoch]
  };
}
