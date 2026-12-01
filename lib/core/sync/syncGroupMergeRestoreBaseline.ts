import {
  compareSyncGroupRestoreEvents, parseSyncGroupRestoreEvent, type SyncGroupRestoreEvent
} from '../../platform/syncGroupRestoreContract.js';

import type { DbPort } from './dbPort.js';
import { SYNC_GROUP_MERGE_CLOCK_MARGIN_MS, predatesSyncGroupMerge } from './syncGroupMerge.js';

/** What an approving device sends along: the newest restore of the group it holds, or that it holds none. */
export async function loadSyncGroupRestoreBaselineNotice(db: DbPort) {
  const [latest] = await db.query<{ [key: string]: unknown }>(`SELECT restored.group_id, restored.restore_id,
    restored.restored_at, restored.source_device_identity_key FROM sync_group_restore_events restored
    JOIN sync_group_local_state local ON local.singleton_id = 1 AND local.state = 'active'
      AND local.group_id = restored.group_id
    ORDER BY restored.restored_at DESC, restored.restore_id DESC LIMIT 1`);
  return JSON.stringify({ version: 1, latest_restore: latest ? parseSyncGroupRestoreEvent(latest) : null });
}

/** `undefined` when nothing usable was sent, which is different from a group that never restored. */
export function parseSyncGroupRestoreBaselineNotice(json: string): SyncGroupRestoreEvent | null | undefined {
  try {
    const value = JSON.parse(json) as { version?: unknown; latest_restore?: unknown };
    if (value.version !== 1) return undefined;
    return value.latest_restore === null ? null : parseSyncGroupRestoreEvent(value.latest_restore);
  } catch {
    return undefined;
  }
}

/**
 * Whether a restore was already behind this device when it merged, so it keeps its library. What the approving
 * device held then settles it; a restore that device had not heard of counts as earlier only when it is dated
 * well before the join. An approving device that said nothing leaves only the date to go by.
 */
export function settledBySyncGroupMerge(ledger: string | null | undefined, event: SyncGroupRestoreEvent) {
  if (!ledger) return false;
  const merge = JSON.parse(ledger) as {
    groupId: string; committedAt: string; restoreBaseline?: SyncGroupRestoreEvent | null;
  };
  if (merge.groupId !== event.group_id) return false;
  if (merge.restoreBaseline === undefined) {
    return predatesSyncGroupMerge(ledger, event.group_id, event.restored_at);
  }
  if (merge.restoreBaseline && compareSyncGroupRestoreEvents(event, merge.restoreBaseline) <= 0) return true;
  return Date.parse(event.restored_at) < Date.parse(merge.committedAt) - SYNC_GROUP_MERGE_CLOCK_MARGIN_MS;
}
