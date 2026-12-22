import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { z } from 'zod';

import { FEED_SYNC_OBJECT_TYPES } from '../feed/feedSyncPayloads.js';

import { attachmentBlockResourceSchema } from './attachmentBlockReceiver.js';
import type { DbPort } from './dbPort.js';
import { encodeFramedSyncStream, type FramedSyncStreamBody } from './framedSyncBinaryStream.js';
import type { FramedSyncFilePort } from './framedSyncFilePort.js';
import { compareFramedSyncInventories } from './framedSyncInventory.js';
import { readFramedSyncInventoryEntry } from './framedSyncInventoryRead.js';
import { loadNodeOwnedArticleResourceNeeds } from './nodeOwnedArticleResourceNeeds.js';
import { REQUEST_SYNC_BATCH_OBJECTS } from './requestSyncBatchContract.js';
import { requestSyncBatchMessages, withRequestSyncBatchSnapshot } from './requestSyncBatchSnapshot.js';
import type { RequestSyncDatabaseHost } from './requestSyncObjectEndpoint.js';
import { prepareRequestSyncWire } from './requestSyncWire.js';
import { WEB_DAV_ATTACHMENT_SUFFIX } from './webDavRelayAttachmentWire.js';
import type { WebDavRelayBodyScope } from './webDavRelayBodyScope.js';

export const webDavRelayPacketSchema = z.object({
  name: z.string().regex(/^\d{8}T\d{6}\.\d{3}Z-[a-f0-9-]{36}(?:\.asset)?\.dat$/u),
  chunks: z.number().int().positive(),
  bytes: z.number().int().positive(),
  through: z.number().int().positive(),
  attachments: z.array(attachmentBlockResourceSchema.shape.storageKey).optional()
});
export const retiredWebDavRelayPacketSchema = z.object({ name: z.string().endsWith('.bin') });
const outboxSchema = z.object({
  sequence: z.number().int().nonnegative(),
  packet: z.union([webDavRelayPacketSchema, retiredWebDavRelayPacketSchema]).nullable()
});
type Packet = z.infer<typeof webDavRelayPacketSchema>;
type Outbox = { sequence: number; packet: Packet | null };

export const webDavRelayBodyOutboxKey = (scope: WebDavRelayBodyScope) => `${scope.key}:outbox`;

export async function readWebDavRelayBodyOutbox(db: DbPort, scope: WebDavRelayBodyScope) {
  const [row] = await db.query<{ value: string }>(
    'SELECT value FROM sync_group_metadata WHERE key = ?', [webDavRelayBodyOutboxKey(scope)]);
  const state = row ? outboxSchema.parse(JSON.parse(row.value)) : { sequence: scope.baseline.sequence, packet: null };
  return { sequence: state.sequence, hasStagedPacket: state.packet !== null,
    packet: state.packet && 'chunks' in state.packet ? state.packet : null };
}

export async function hasWebDavRelayPublishedChanges(db: DbPort, scope: WebDavRelayBodyScope) {
  const state = await readWebDavRelayBodyOutbox(db, scope);
  return state.sequence > scope.outgoingStartSequence || scope.outgoingHasAttachments;
}

export async function writeWebDavRelayBodyOutbox(db: DbPort, scope: WebDavRelayBodyScope, state: Outbox) {
  await db.run(`INSERT INTO sync_group_metadata (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  [webDavRelayBodyOutboxKey(scope), JSON.stringify(state), new Date().toISOString()]);
}

export async function hasWebDavRelayBodyToSend(db: DbPort, scope: WebDavRelayBodyScope) {
  const state = await readWebDavRelayBodyOutbox(db, scope);
  if (state.hasStagedPacket) return true;
  const [row] = await db.query<{ pending: number }>(`SELECT (
    EXISTS (SELECT 1 FROM sync_object_state WHERE object_type IN (${RELAYED_STATE_TYPES_SQL}) AND state_seq > ?)
    OR EXISTS (SELECT 1 FROM webdav_relay_review_sequence WHERE state_seq > ?)
  ) AS pending`, [state.sequence, state.sequence]);
  return row?.pending === 1;
}

/** Bodies own the plain slot; attachments and repairs stage beside it, so neither can hold back text. */
export function webDavRelayPacketDirectory(scope: WebDavRelayBodyScope, kind?: 'attachment' | 'repair') {
  const path = `webdav-relay/${scope.key.split(':').slice(1).join('-')}`;
  // Native transports accept only this shape, so the kind is folded into the trailing hash.
  return kind ? `${path.slice(0, -64)}${bytesToHex(sha256(new TextEncoder().encode(`${path}:${kind}`)))}` : path;
}

type FreezeInput = {
  host: RequestSyncDatabaseHost;
  files: FramedSyncFilePort;
  groupKey: Uint8Array;
  scope: WebDavRelayBodyScope;
  sequence: number;
  upper: number;
  includeAttachments?: boolean;
  signal?: AbortSignal;
};

export function freezeWebDavRelayBodyPacket(input: FreezeInput) {
  return input.host.readSnapshot(async db => {
    const rows = await db.query<Row>(`
      SELECT object_type, object_id AS node_id, state_seq, NULL AS op_id
      FROM sync_object_state WHERE object_type IN (${RELAYED_STATE_TYPES_SQL}) AND state_seq > ? AND state_seq <= ?
      UNION ALL
      SELECT 'node' AS object_type, review.node_id, position.state_seq, review.op_id
      FROM webdav_relay_review_sequence position JOIN review_log review ON review.op_id = position.op_id
      WHERE position.state_seq > ? AND position.state_seq <= ?
      ORDER BY state_seq LIMIT ?`, [input.sequence, input.upper, input.sequence, input.upper, REQUEST_SYNC_BATCH_OBJECTS]);
    if (!rows.length) return null;
    const candidates = collectCandidates(rows);
    const selections = candidates.map(candidate => ({ objectType: candidate.objectType, globalId: candidate.nodeId,
      requestId: crypto.getRandomValues(new Uint8Array(16)),
      resolve: () => selectChanges(db, candidate) }));
    return withRequestSyncBatchSnapshot({ ...input.host, readSnapshot: read => read(db) }, selections,
      input.signal, async objects => {
        for (const object of objects) if (object.kind === 'error') throw new Error(object.result.error);
        // A group can contain later rows. Stop before the first group that did not fit.
        const next = candidates[objects.length];
        const through = next ? next.firstSequence - 1 : rows[rows.length - 1]!.state_seq;
        const ids = candidates.slice(0, objects.length).filter(candidate => candidate.objectType === 'node' && candidate.body)
          .map(candidate => candidate.nodeId);
        const attachments = input.includeAttachments && ids.length
          ? (await loadNodeOwnedArticleResourceNeeds(db, ids)).needs.map(need => need.storageKey) : [];
        const packet = await writePacket(input, objects);
        return { ...packet, through, ...(attachments.length ? { attachments } : {}) };
      });
  }, input.signal);
}

/** Besides Topics and reviews, Feed objects ride the relay; a post's body travels inline with it. */
const RELAYED_STATE_TYPES_SQL = ['node', ...FEED_SYNC_OBJECT_TYPES].map(type => `'${type}'`).join(', ');

type Row = { object_type: string; node_id: string; state_seq: number; op_id: string | null };
type Candidate = { objectType: string; nodeId: string; firstSequence: number; body: boolean; reviewIds: string[] };

function collectCandidates(rows: readonly Row[]) {
  const candidates = new Map<string, Candidate>();
  for (const row of rows) {
    const key = JSON.stringify([row.object_type, row.node_id]);
    const candidate = candidates.get(key) ?? {
      objectType: row.object_type, nodeId: row.node_id, firstSequence: row.state_seq, body: false, reviewIds: []
    };
    if (row.op_id === null) candidate.body = true;
    else candidate.reviewIds.push(row.op_id);
    candidates.set(key, candidate);
  }
  return [...candidates.values()];
}

async function selectChanges(db: DbPort, candidate: Candidate) {
  const entry = await readFramedSyncInventoryEntry(db, { objectType: candidate.objectType, globalId: candidate.nodeId });
  if (!entry || entry.unready) throw new Error('webdav_relay_body_unavailable');
  const [difference] = compareFramedSyncInventories({ local: [entry], remote: [] });
  if (!difference) throw new Error('webdav_relay_body_unavailable');
  if (candidate.objectType !== 'node') return difference;
  const need = difference.need;
  return { ...difference, need: { ...need, reviewFactIds: candidate.reviewIds, resourceHashes: [],
    sharedState: candidate.body && need.sharedState,
    frontierFactIds: candidate.body ? need.frontierFactIds : [],
    requiredRelationIds: candidate.body ? need.requiredRelationIds : [],
    stateFactIds: candidate.body
      ? need.stateFactIds?.filter(value => value.startsWith('["node_text_alternative",')) ?? [] : [] } };
}

async function writePacket(input: FreezeInput, objects: Parameters<typeof requestSyncBatchMessages>[0]) {
  const requestId = crypto.getRandomValues(new Uint8Array(16));
  const wire = await prepareRequestSyncWire({ context: input.scope.send, groupKey: input.groupKey,
    ...(input.signal ? { signal: input.signal } : {}), messages: id => requestSyncBatchMessages(objects, id, requestId) });
  return stageWebDavRelayPacket(input.files, input.scope, wire);
}

export async function stageWebDavRelayPacket(files: FramedSyncFilePort, scope: WebDavRelayBodyScope,
  wire: FramedSyncStreamBody, suffix: '.dat' | typeof WEB_DAV_ATTACHMENT_SUFFIX | '.repair.dat' = '.dat',
  directory = webDavRelayPacketDirectory(scope)) {
  // The caller holds the slot exclusively, and has checked that no pending packet references it.
  await files.remove(directory);
  let bytes = 0;
  let chunks = 0;
  for await (const chunk of encodeFramedSyncStream(wire)) {
    await files.write(`${directory}/${chunks++}`, chunk);
    bytes += chunk.length;
  }
  const time = new Date().toISOString().replace(/[:-]/gu, '');
  return { name: `${time}-${crypto.randomUUID()}${suffix}`, chunks, bytes };
}

export function webDavRelayPacketBytes(files: FramedSyncFilePort, scope: WebDavRelayBodyScope, packet: Pick<Packet, 'bytes' | 'chunks'>,
  directory = webDavRelayPacketDirectory(scope)) {
  return { bytes: packet.bytes, fileRange: { directory, count: packet.chunks }, async *chunks() {
    for (let index = 0; index < packet.chunks; index++) {
      const chunk = await files.read(`${directory}/${index}`);
      if (!chunk) throw new Error('webdav_relay_pending_bytes_missing');
      yield chunk;
    }
  } };
}
