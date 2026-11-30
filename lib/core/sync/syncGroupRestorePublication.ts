import { parseSyncGroupRestoreEvent, type SyncGroupRestoreEvent } from '../../platform/syncGroupRestoreContract.js';

import type { DbPort } from './dbPort.js';
import { loadLatestSyncGroupRestoreEvent } from './syncGroupRestoreEvents.js';

// The caller commits publication and membership in the same transaction.
export async function publishSyncGroupRestoreEvent(port: DbPort, value: SyncGroupRestoreEvent) {
  const event = parseSyncGroupRestoreEvent(value);
  // Others drop a restore that sorts before one they hold, so a slow clock must still publish a newer one.
  const latest = (await loadLatestSyncGroupRestoreEvent(port, event.group_id))?.event.restored_at;
  const restoredAt = latest && latest >= event.restored_at
    ? new Date(Date.parse(latest) + 1).toISOString() : event.restored_at;
  const tables = new Set((await port.query<{ name: string }>(
    "SELECT name FROM sqlite_master WHERE type = 'table'"
  )).map((row) => row.name));
  for (const table of [
    'node_version_local_holds',
    'node_version_device_revisions', 'node_version_local_source_revisions',
    'sync_push_ack']) {
    if (tables.has(table)) await port.run(`DELETE FROM ${table}`);
  }
  await port.run(`UPDATE node_version_local_proof_state SET library_epoch = ?, proof_revision = 0
    WHERE singleton_id = 1`, [event.restore_id]);
  if (tables.has('sync_state_sequence')) {
    await port.run('UPDATE sync_state_sequence SET source_epoch = ? WHERE singleton_id = 1', [event.restore_id]);
  }
  await port.run(`INSERT INTO sync_group_restore_events
    (restore_id, group_id, restored_at, source_device_identity_key, applied_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)`, [event.restore_id, event.group_id, restoredAt,
    event.source_device_identity_key, event.restored_at, event.restored_at]);
}
