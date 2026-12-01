import {
  compareSyncGroupRestoreEvents,
  parseSyncGroupRestoreEvent,
  type SyncGroupRestoreEvent
} from '../../platform/syncGroupRestoreContract.js';

import type { DbPort } from './dbPort.js';
import { SYNC_GROUP_MERGE_LEDGER_SQL } from './syncGroupMerge.js';
import { settledBySyncGroupMerge } from './syncGroupMergeRestoreBaseline.js';

interface RestoreRow extends SyncGroupRestoreEvent {
  [key: string]: unknown;
  applied_at: string | null;
}

export async function loadLatestSyncGroupRestoreEvent(port: DbPort, groupId: string) {
  const [row] = await port.query<RestoreRow>(`SELECT group_id, restore_id, restored_at,
    source_device_identity_key, applied_at FROM sync_group_restore_events
    WHERE group_id = ? ORDER BY restored_at DESC, restore_id DESC LIMIT 1`, [groupId]);
  return row ? { event: parseSyncGroupRestoreEvent(row), applied: row.applied_at !== null } : null;
}

export async function receiveSyncGroupRestoreEvent(port: DbPort, incoming: SyncGroupRestoreEvent) {
  const event = parseSyncGroupRestoreEvent(incoming);
  const current = await loadLatestSyncGroupRestoreEvent(port, event.group_id);
  if (current && compareSyncGroupRestoreEvents(current.event, event) >= 0) return current;
  // A merging device keeps its own library, so a restore the group made before it joined is already settled.
  const [ledger] = await port.query<{ [key: string]: unknown; value: string }>(SYNC_GROUP_MERGE_LEDGER_SQL);
  const applied = settledBySyncGroupMerge(ledger?.value, event);
  const now = new Date().toISOString();
  await port.run(`INSERT INTO sync_group_restore_events
    (restore_id, group_id, restored_at, source_device_identity_key, applied_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`, [event.restore_id, event.group_id,
    event.restored_at, event.source_device_identity_key, applied ? now : null, now]);
  return { event, applied };
}

export async function markSyncGroupRestoreApplied(
  port: DbPort, event: SyncGroupRestoreEvent, appliedAt = new Date().toISOString()
) {
  const latest = await loadLatestSyncGroupRestoreEvent(port, event.group_id);
  if (!latest || latest.event.restore_id !== event.restore_id) {
    throw new Error('sync_group_restore_superseded');
  }
  await port.run(`UPDATE sync_group_restore_events SET applied_at = ?
    WHERE restore_id = ? AND applied_at IS NULL`, [appliedAt, event.restore_id]);
}
