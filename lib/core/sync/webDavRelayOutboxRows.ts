// What the DAV outbox sends is what LAN sync exchanges: the same state rows, under the same object identities.
import { NODE_CHILD_STATE_TYPES_SQL, nodeChildOwnerSql, nodeChildPayloadExistsSql } from '../database/nodeChildStateSql.js';
import { FEED_SYNC_OBJECT_TYPES } from '../feed/feedSyncPayloads.js';

import type { DbPort } from './dbPort.js';
import { compareFramedSyncInventories } from './framedSyncInventory.js';
import { readFramedSyncInventoryEntry } from './framedSyncInventoryRead.js';
import { framedSyncStandaloneStateSql } from './framedSyncObjectStateInventory.js';

export type WebDavRelayOutboxRow = {
  object_type: string; node_id: string; state_seq: number; op_id: string | null;
  child_fact_id: string | null; with_body: number;
};
type Candidate = {
  objectType: string; nodeId: string; firstSequence: number; body: boolean; reviewIds: string[]; childFactIds: string[];
};

const owner = nodeChildOwnerSql('sync_object_state');
const feedTypes = FEED_SYNC_OBJECT_TYPES.map(type => `'${type}'`).join(',');
const childOfNode = `(object_type IN (${NODE_CHILD_STATE_TYPES_SQL}) AND ${nodeChildPayloadExistsSql('sync_object_state')}
  AND EXISTS (SELECT 1 FROM framed_sync_inventory owner
    WHERE owner.object_type = 'node' AND owner.object_id = ${owner}))`;
// A document whose text this device does not hold has nothing to send, and must not hold back the rest.
const heldDocument = `(object_type != 'external_document' OR deleted_at IS NOT NULL OR NOT EXISTS (
  SELECT 1 FROM external_documents WHERE document_id = object_id AND octet_length(content) = 0
    AND body_blob_hash != 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'))`;

/**
 * Parameters: body cursor, state cursor, upper bound, row limit.
 * A child state of a node still waiting to be sent brings the body along, so the other device has the node.
 */
const ROWS_SQL = `
  WITH bounds(body_after, state_after, upper_bound) AS (SELECT ?, ?, ?)
  SELECT 'node' AS object_type, object_id AS node_id, state_seq, NULL AS op_id, NULL AS child_fact_id, 1 AS with_body
  FROM sync_object_state, bounds WHERE object_type = 'node' AND state_seq > body_after AND state_seq <= upper_bound
  UNION ALL
  SELECT object_type, object_id, state_seq, NULL, NULL, 1 FROM sync_object_state, bounds
  WHERE state_seq > CASE WHEN object_type IN (${feedTypes}) THEN body_after ELSE state_after END
    AND state_seq <= upper_bound
    AND ${framedSyncStandaloneStateSql()} AND ${heldDocument}
  UNION ALL
  SELECT 'node', ${owner}, state_seq, NULL, json_array(object_type, object_id, content_hash) || '',
    EXISTS (SELECT 1 FROM sync_object_state body WHERE body.object_type = 'node' AND body.object_id = ${owner}
      AND body.state_seq > body_after)
  FROM sync_object_state, bounds WHERE state_seq > state_after AND state_seq <= upper_bound AND ${childOfNode}
    AND NOT (${framedSyncStandaloneStateSql()})
  UNION ALL
  SELECT 'node', review.node_id, position.state_seq, review.op_id, NULL, 0
  FROM bounds, webdav_relay_review_sequence position JOIN review_log review ON review.op_id = position.op_id
  WHERE position.state_seq > body_after AND position.state_seq <= upper_bound
  ORDER BY state_seq LIMIT ?`;

export function readWebDavRelayOutboxRows(db: DbPort, cursor: { sequence: number; stateSequence: number },
  upper: number, limit: number) {
  return db.query<WebDavRelayOutboxRow>(ROWS_SQL, [cursor.sequence, cursor.stateSequence, upper, limit]);
}

export function collectWebDavRelayCandidates(rows: readonly WebDavRelayOutboxRow[]) {
  const candidates = new Map<string, Candidate>();
  for (const row of rows) {
    const key = JSON.stringify([row.object_type, row.node_id]);
    const candidate = candidates.get(key) ?? { objectType: row.object_type, nodeId: row.node_id,
      firstSequence: row.state_seq, body: false, reviewIds: [], childFactIds: [] };
    if (row.with_body) candidate.body = true;
    if (row.op_id !== null) candidate.reviewIds.push(row.op_id);
    if (row.child_fact_id !== null) candidate.childFactIds.push(row.child_fact_id);
    candidates.set(key, candidate);
  }
  return [...candidates.values()];
}

/** A node travels as only what changed: its body when it did, plus the changed states and reviews. */
export async function selectWebDavRelayChanges(db: DbPort, candidate: Candidate) {
  const entry = await readFramedSyncInventoryEntry(db, { objectType: candidate.objectType, globalId: candidate.nodeId });
  // Missing version text holds back the body and reviews, not the states recorded beside it.
  if (!entry || (entry.unready && (candidate.body || candidate.reviewIds.length))) {
    throw new Error('webdav_relay_body_unavailable');
  }
  const [difference] = compareFramedSyncInventories({ local: [entry], remote: [] });
  if (!difference) throw new Error('webdav_relay_body_unavailable');
  if (candidate.objectType !== 'node') return difference;
  const need = difference.need;
  const alternatives = candidate.body
    ? need.stateFactIds?.filter(value => value.startsWith('["node_text_alternative",')) ?? [] : [];
  return { ...difference, need: { ...need, reviewFactIds: candidate.reviewIds, resourceHashes: [],
    sharedState: candidate.body && need.sharedState,
    frontierFactIds: candidate.body ? need.frontierFactIds : [],
    requiredRelationIds: candidate.body ? need.requiredRelationIds : [],
    stateFactIds: [...new Set([...alternatives, ...candidate.childFactIds])] } };
}
