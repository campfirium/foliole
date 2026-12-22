import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { parseSyncGroupLocalAdoption, SYNC_GROUP_LOCAL_ADOPTION_KEY } from '../../lib/core/sync/syncGroupLocalAdoption.js';
import { SYNC_GROUP_MERGE_LEDGER_SQL } from '../../lib/core/sync/syncGroupMerge.js';
import { settledBySyncGroupMerge } from '../../lib/core/sync/syncGroupMergeRestoreBaseline.js';
import { SYNC_GROUP_OVERWRITE_PROGRESS_KEY } from '../../lib/core/sync/syncGroupOverwriteProgress.js';
import {
  SYNC_GROUP_ABANDONED_RESTORE_PROOF_SQL,
  SYNC_GROUP_RESTORE_SOURCE_DEVICE_SQL,
  SYNC_GROUP_RESTORE_SOURCE_REMOVALS_SQL,
  syncGroupRestoreSourceDeparted
} from '../../lib/core/sync/syncGroupRestoreSettlement.js';
import type { SyncGroupDevicePayload } from '../../lib/platform/syncGroupContract.js';
import type {
  SyncGroupMemberStatePayload,
  SyncGroupRemovalDecisionPayload
} from '../../lib/platform/syncGroupMemberStateContract.js';
import {
  compareSyncGroupRestoreEvents,
  parseSyncGroupRestoreEvent,
  syncGroupRestorePeersReady,
  type SyncGroupRestoreState
} from '../../lib/platform/syncGroupRestoreContract.js';
import { isMobileSyncPlatform } from '../../lib/platform/syncSchedulingPlatform.js';

export { syncGroupRestorePeersReady };

/**
 * Settles a restore that can no longer arrive, so ordinary sync merges instead of waiting forever: its source
 * is a phone, which nothing can fetch a library from, or a computer that was removed or left. A half received
 * overwrite from a departed computer is given up too; ordinary sync fills in the rest.
 */
export function settleUnreceivableDesktopSyncGroupRestore(
  driver: DatabaseDriver, local: SyncGroupRestoreState | null,
  incoming: Pick<SyncGroupMemberStatePayload, 'devices' | 'removals'>, now: string
) {
  if (!local || local.applied) return local;
  const { event } = local;
  const metadata = (name: string) => driver.queryOne('SELECT 1 AS value FROM sync_group_metadata WHERE key = ?', [name]);
  const key = [event.group_id, event.source_device_identity_key];
  const known = driver.queryAll<SyncGroupDevicePayload & Record<string, unknown>>(
    SYNC_GROUP_RESTORE_SOURCE_DEVICE_SQL, key);
  // A computer that only heard of the restore through another one has not merged the phone yet.
  const source = known[0] ??
    incoming.devices.find((device) => device.device_identity_key === event.source_device_identity_key);
  if (source && isMobileSyncPlatform(source.platform)) {
    if (metadata(SYNC_GROUP_OVERWRITE_PROGRESS_KEY)) return local;
  } else {
    // An adopting device receives from its provider, and the progress it keeps belongs to that.
    if (metadata(SYNC_GROUP_LOCAL_ADOPTION_KEY)) return local;
    const removals = driver.queryAll<SyncGroupRemovalDecisionPayload & Record<string, unknown>>(
      SYNC_GROUP_RESTORE_SOURCE_REMOVALS_SQL, key);
    if (!syncGroupRestoreSourceDeparted(event, [...known, ...incoming.devices],
      [...removals, ...incoming.removals])) return local;
    driver.execute('DELETE FROM sync_group_metadata WHERE key = ?', [SYNC_GROUP_OVERWRITE_PROGRESS_KEY]);
    driver.execute(SYNC_GROUP_ABANDONED_RESTORE_PROOF_SQL, [event.group_id, event.restore_id]);
  }
  driver.execute('UPDATE sync_group_restore_events SET applied_at = ? WHERE restore_id = ? AND applied_at IS NULL',
    [now, event.restore_id]);
  return { event, applied: true };
}

interface RestoreRow {
  [key: string]: unknown;
  applied_at: string | null;
  group_id: string;
  restore_id: string;
  restored_at: string;
  source_device_identity_key: string;
}

export function loadDesktopSyncGroupRestoreState(driver: DatabaseDriver, groupId: string) {
  const row = driver.queryOne<RestoreRow>(`SELECT group_id, restore_id, restored_at,
    source_device_identity_key, applied_at FROM sync_group_restore_events
    WHERE group_id = ? ORDER BY restored_at DESC, restore_id DESC LIMIT 1`, [groupId]);
  return row ? { event: parseSyncGroupRestoreEvent(row), applied: row.applied_at !== null } : null;
}

/** The one device this computer has to receive a whole library from: the one it joins from, or a restore's source. */
export function loadDesktopPendingSyncGroupRestoreSource(driver: DatabaseDriver, groupId: string) {
  const adoption = parseSyncGroupLocalAdoption(driver.queryOne<{ value: string }>(
    'SELECT value FROM sync_group_metadata WHERE key = ?', [SYNC_GROUP_LOCAL_ADOPTION_KEY])?.value);
  if (adoption) return adoption.groupId === groupId ? adoption.providerDeviceId : null;
  const restore = loadDesktopSyncGroupRestoreState(driver, groupId);
  return restore && !restore.applied ? restore.event.source_device_identity_key : null;
}

export function receiveDesktopSyncGroupRestoreState(
  driver: DatabaseDriver, groupId: string, incoming: SyncGroupRestoreState | null
) {
  const current = loadDesktopSyncGroupRestoreState(driver, groupId);
  if (!incoming) return current;
  const event = parseSyncGroupRestoreEvent(incoming.event);
  if (event.group_id !== groupId) throw new Error('sync_group_restore_group_mismatch');
  if (current && compareSyncGroupRestoreEvents(current.event, event) >= 0) return current;
  const applied = settledBySyncGroupMerge(
    driver.queryOne<{ value: string }>(SYNC_GROUP_MERGE_LEDGER_SQL)?.value, event);
  const now = new Date().toISOString();
  driver.execute(`INSERT INTO sync_group_restore_events
    (restore_id, group_id, restored_at, source_device_identity_key, applied_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`, [event.restore_id, event.group_id, event.restored_at,
    event.source_device_identity_key, applied ? now : null, now]);
  return { event, applied };
}
