import { hexToBytes } from '@noble/hashes/utils.js';

import { externalFolderVisibleSql } from '../database/externalFolderMembershipVisibility.js';
import { NODE_CHILD_STATE_TYPES_SQL, nodeChildOwnerSql, nodeChildPayloadExistsSql } from '../database/nodeChildStateSql.js';
import { ROOT_CHILD_ORDER_ID } from '../database/parentChildOrder.js';
import { isWorkspaceSettingObject } from '../database/settingDataPolicy.js';

import type { DbPort, DbRow } from './dbPort.js';
import type { FramedSyncInventoryEntry } from './framedSyncInventory.js';
import { SYNC_POLICY_HOST_PRIVATE_OBJECT_TYPES } from './syncObjectPolicy.js';

/** Existing write-maintained object identities, matching the native identity copy surface. */
export const FRAMED_SYNC_STATE_OBJECT_TYPES = [
  'external_document', 'external_folder', 'import_source', 'node_open_state', 'node_reading',
  'node_text_alternative', 'parent_child_order', 'node_reading_resume',
  'setting', 'view_state', 'watched_folder', 'topic_daily_count',
  'foreground_source', 'daily_flow', 'feed_source', 'feed_item', 'feed_item_state', 'feed_item_progress', 'feed_handoff'
] as const;

const sharedTypes = FRAMED_SYNC_STATE_OBJECT_TYPES.filter((type) =>
  type !== 'view_state' || !SYNC_POLICY_HOST_PRIVATE_OBJECT_TYPES.includes(type));

const sharedSettingPrefix = 'user_space:';
const STATE_INVENTORY_READ_BATCH = 4096;

export function isFramedSyncSharedStateObject(type: string, objectId: string) {
  return sharedTypes.some((candidate) => candidate === type)
    && (type !== 'setting' || isWorkspaceSettingObject(objectId));
}

/**
 * Which `sync_object_state` rows sync exchanges as objects of their own; the other node child states travel inside
 * their node. The unary plus leaves the index to the caller's key.
 */
export function framedSyncStandaloneStateSql() {
  return `
    +object_type IN (${sharedTypes.map((type) => `'${type}'`).join(',')})
      AND (object_type != 'daily_flow' OR EXISTS(SELECT 1 FROM daily_flow_sync_facts f
        WHERE f.id=object_id AND f.kind!='create'))
      AND (object_type != 'setting' OR object_id LIKE '${sharedSettingPrefix}%')
      AND (object_type NOT IN (${NODE_CHILD_STATE_TYPES_SQL})
        OR (object_type = 'parent_child_order' AND object_id = '${ROOT_CHILD_ORDER_ID}')
        OR (deleted_at IS NOT NULL AND NOT EXISTS
          (SELECT 1 FROM framed_sync_inventory owner WHERE owner.object_type = 'node'
            AND owner.object_id = ${nodeChildOwnerSql('sync_object_state')})))
      AND (object_type NOT IN ('import_source', 'topic_daily_count') OR ${nodeChildPayloadExistsSql('sync_object_state')})
      AND (object_type != 'external_folder' OR ${externalFolderVisibleSql('object_id')})
      AND (object_type != 'external_document' OR ${externalFolderVisibleSql(
    '(SELECT folder_id FROM external_documents WHERE document_id = object_id)')})`;
}

interface StateRow extends DbRow {
  content_hash: string;
  current_version_id: string | null;
  object_id: string;
  object_type: string;
  body_blob_hash: string | null;
  daily_flow_root_id: string | null;
  daily_flow_complete: number | null;
  daily_flow_current: number;
  daily_flow_unready: number;
  daily_flow_node_id: string | null;
}

export async function readFramedSyncObjectStateInventory(
  port: DbPort, key?: Readonly<{ globalId: string; objectType: string }>
): Promise<FramedSyncInventoryEntry[]> {
  // octet_length reads the size from the record header, so no document text is loaded.
  // Each page continues after the last object.
  const sql = `SELECT object_type, object_id, content_hash, current_version_id,
    CASE WHEN object_type = 'external_document' AND deleted_at IS NULL THEN
      (SELECT body_blob_hash FROM external_documents WHERE document_id = object_id
        AND (octet_length(content) > 0 OR body_blob_hash =
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'))
      ELSE NULL END AS body_blob_hash
    , CASE WHEN object_type='daily_flow' THEN (SELECT root_id FROM daily_flow_sync_facts WHERE id=object_id) END AS daily_flow_root_id
    , 0 AS daily_flow_complete, 0 AS daily_flow_current, 0 AS daily_flow_unready
    , CASE WHEN object_type='daily_flow' THEN (SELECT json_extract(payload_json,'$.nodeId')
      FROM daily_flow_sync_facts WHERE id=object_id) END AS daily_flow_node_id
    FROM sync_object_state WHERE ${framedSyncStandaloneStateSql()}
      ${key ? 'AND object_type = ? AND object_id = ?' :
    'AND (object_type, object_id) > (?, ?)'}
    ORDER BY object_type, object_id ${key ? '' : 'LIMIT ?'}`;
  const entries: FramedSyncInventoryEntry[] = [];
  let afterType = '';
  let afterId = '';
  for (;;) {
    const rows = await port.query<StateRow>(sql, key ? [key.objectType, key.globalId] :
      [afterType, afterId, STATE_INVENTORY_READ_BATCH]);
    for (const row of rows) if (isFramedSyncSharedStateObject(row.object_type, row.object_id)) entries.push(stateEntry(row));
    if (key || rows.length < STATE_INVENTORY_READ_BATCH) return entries;
    afterType = rows[rows.length - 1]!.object_type;
    afterId = rows[rows.length - 1]!.object_id;
  }
}

function stateEntry(row: StateRow): FramedSyncInventoryEntry {
  if (!/^[a-f0-9]{64}$/u.test(row.content_hash)) {
    throw new Error('framed_sync_inventory_state_hash_invalid');
  }
  return { frontierFactIds: [], globalId: row.object_id, objectType: row.object_type,
    ...(row.daily_flow_root_id ? { dailyFlowRootId: row.daily_flow_root_id,
      dailyFlowNodeIds: row.daily_flow_node_id ? [row.daily_flow_node_id] : [],
      dailyFlowComplete: row.daily_flow_complete === 1, dailyFlowCurrent: row.daily_flow_current === 1,
      ...(row.daily_flow_unready === 1 ? { unready: true } : {}) } : {}),
    requiredRelationIds: [], resourceHashes: row.body_blob_hash ? [hexToBytes(row.body_blob_hash)] : [], reviewFactIds: [],
    sharedStateHash: hexToBytes(row.content_hash),
    stateFactIds: [framedSyncObjectStateFactId(row.object_type, row.content_hash)] };
}

export function framedSyncObjectStateFactId(type: string, hash: string) {
  return `${type}:${hash}`;
}
