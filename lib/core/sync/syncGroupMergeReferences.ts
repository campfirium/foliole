import { computeSyncContentHash } from '../database/syncState.js';
import { NEXT_SYNC_STATE_SEQ_SQL } from '../database/syncStateSequenceSchemaStatements.js';

import type { DbPort } from './dbPort.js';
import { SYNC_OBJECT_PAYLOAD_SQL_BY_TYPE } from './syncObjectPayloadSql.js';

/** Records only this device keeps about a node; the phone has none of these tables. */
const LOCAL_REFERENCES = [
  ['incoming_updates', 'topic_id'], ['mirror_articles', 'article_id'], ['keep_import_items', 'last_node_id'],
  ['assistant_thread_index', 'location_node_id']
] as const;

/** Runs while the original still exists: some of these records disappear with it. */
export async function moveMergedNodeReferences(db: DbPort, nodeId: string, keptId: string,
  hostName: string, now: string) {
  const tables = new Set((await db.query<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table'"))
    .map((table) => table.name));
  for (const [table, column] of LOCAL_REFERENCES) {
    if (tables.has(table)) await db.run(`UPDATE ${table} SET ${column} = ? WHERE ${column} = ?`, [keptId, nodeId]);
  }
  await moveImportSources(db, nodeId, keptId, hostName, now);
}

async function moveImportSources(db: DbPort, nodeId: string, keptId: string, hostName: string, now: string) {
  const sources = await db.query<{ source_fingerprint: string }>(
    'SELECT source_fingerprint FROM import_sources WHERE latest_node_id = ?', [nodeId]);
  for (const { source_fingerprint: id } of sources) {
    await db.run('UPDATE import_sources SET latest_node_id = ? WHERE source_fingerprint = ?', [keptId, id]);
    const [row] = await db.query<{ payload_json: string }>(SYNC_OBJECT_PAYLOAD_SQL_BY_TYPE.import_source, [id]);
    await db.run(`INSERT INTO sync_object_state
        (object_type, object_id, state_seq, current_version_id, content_hash,
          last_modified_by_host_name, updated_at, deleted_at, sync_dirty)
        VALUES ('import_source', ?, ${NEXT_SYNC_STATE_SEQ_SQL}, NULL, ?, ?, ?, NULL, 1)
        ON CONFLICT(object_type, object_id) DO UPDATE SET state_seq = excluded.state_seq,
          content_hash = excluded.content_hash, last_modified_by_host_name = excluded.last_modified_by_host_name,
          updated_at = excluded.updated_at, deleted_at = NULL, sync_dirty = 1`,
    [id, computeSyncContentHash('import_source', JSON.parse(row!.payload_json) as Record<string, string | null>), hostName, now]);
  }
}
