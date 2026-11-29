import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';

import type { DbPort } from './dbPort.js';
import { loadActiveSyncGroupMerge } from './syncGroupMerge.js';
import type { SyncObjectRecord } from './syncObjectRecord.js';

const LIVE_ROW_SQL = {
  import_source: 'SELECT 1 FROM import_sources WHERE source_fingerprint = ?',
  external_document: 'SELECT 1 FROM external_documents WHERE document_id = ? AND is_present = 1'
};

/**
 * A source record removed before a merging join must not remove the copy this device was still using.
 * Date the live copy after the removal so the members that removed it take it back.
 */
export async function keepMergedSourceRecord(port: DbPort, record: SyncObjectRecord, hostName = 'sync-remote') {
  if (!record.deleted_at || (record.object_type !== 'import_source' && record.object_type !== 'external_document')) {
    return false;
  }
  const merge = await loadActiveSyncGroupMerge(port);
  if (!merge?.predates(record.deleted_at)) return false;
  // The row itself must be there too: it is what the other members take back.
  const [live] = await port.query(`SELECT 1 FROM sync_object_state
    WHERE object_type = ? AND object_id = ? AND deleted_at IS NULL AND EXISTS (${LIVE_ROW_SQL[record.object_type]})`,
  [record.object_type, record.object_id, record.object_id]);
  if (!live) return false;
  const after = Math.max(Date.now(), Date.parse(record.updated_at) + 1);
  await port.run(`UPDATE sync_object_state SET state_seq = ${NEXT_SYNC_STATE_SEQ_SQL}, updated_at = ?,
      last_modified_by_host_name = ?, sync_dirty = 1 WHERE object_type = ? AND object_id = ?`,
  [new Date(after).toISOString(), hostName, record.object_type, record.object_id]);
  return true;
}
