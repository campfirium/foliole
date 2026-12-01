// What must hold once every device has synced: same content, nothing lost, nothing coming back.
import { createHash } from 'node:crypto';

import { historyOf } from './syncSimulatorHistory.testSupport.js';
import type { StrandedNodes } from './syncSimulatorKnownDefects.testSupport.js';
import { sameReading } from './syncSimulatorReadingOps.testSupport.js';
import { STATE_PARTS, stateDigest, stateProblems } from './syncSimulatorStateInvariants.testSupport.js';
import { isMember, type SimDevice, type SimWorld, type SimWrite, storedReading } from './syncSimulatorWorld.testSupport.js';

const rows = (device: SimDevice, sql: string, ...params: unknown[]) => device.peer.sqlite.prepare(sql).all(...params);

const USER_NODES = `id NOT LIKE 'special-%' AND virtual_filter IS NULL AND parent_id IS NOT 'special-virtual-root'`;

/** What a user would see, read the same way from desktop and phone libraries. */
export function simDigest(device: SimDevice) {
  const nodes = rows(device, `SELECT id, parent_id, kind, title, content, reveal, anchor_link,
    anchor_resolution_status, anchor_source_version_id, sync_dirty, deleted_at IS NOT NULL AS trashed FROM nodes WHERE ${USER_NODES} ORDER BY id`) as Record<string, unknown>[];
  return {
    nodes: Object.fromEntries(nodes.map(({ id, content, ...rest }) =>
      [String(id), { ...rest, content: createHash('sha256').update(String(content ?? '')).digest('hex').slice(0, 12) }])),
    reading: rows(device, 'SELECT node_id, state, next_at, priority, repetition_count FROM node_reading ORDER BY node_id'),
    review: rows(device, 'SELECT node_id, due, state, reps, lapses FROM node_review ORDER BY node_id'),
    reviewLog: rows(device, 'SELECT op_id, node_id, grade, reviewed_at FROM review_log ORDER BY op_id'),
    ...stateDigest(device)
  };
}

/** An edit survives in the text, in the current version's ancestry, or as a candidate or copy a user can reach. */
function holdsEdit(world: SimWorld, device: SimDevice, write: SimWrite) {
  const marker = `%${write.marker}%`;
  const found = (sql: string, ...params: unknown[]) => rows(device, sql, ...params).length > 0;
  return found('SELECT 1 FROM nodes WHERE content LIKE ?', marker)
    // Parent links a collection deleted still count: the edit was history when the group line passed it.
    || found(`WITH RECURSIVE links(version_id, parent_version_id) AS (
        SELECT version_id, parent_version_id FROM node_sync_version_parents
        UNION SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)),
      line(version_id) AS (SELECT current_version_id FROM nodes WHERE id = ?
        UNION SELECT p.parent_version_id FROM links p JOIN line l ON l.version_id = p.version_id)
      SELECT 1 FROM line WHERE version_id = ?`, JSON.stringify([...historyOf(world).edges.values()]), write.nodeId,
    write.versionId)
    || found('SELECT 1 FROM node_text_alternatives WHERE body_text LIKE ?', marker)
    || found('SELECT 1 FROM node_sync_conflicts WHERE snapshot_json LIKE ?', marker);
}

/** What the group should still hold: not what was replaced, nor what stays with a device outside it. */
const expected = (write: SimWrite) => !write.discarded && (!write.away || isMember(write.away));

function lost(world: SimWorld, stranded: StrandedNodes) {
  const problems: string[] = [];
  const gone = world.gone;
  for (const device of world.devices.filter(isMember)) {
    for (const write of world.writes.filter(expected)) {
      if (write.marker && !gone.has(write.nodeId) && !stranded.get(write.nodeId)?.has(device.id)
        && !holdsEdit(world, device, write)) {
        problems.push(`not lost: ${device.id} no longer holds edit ${write.marker} of ${write.nodeId}`);
      }
    }
    for (const { opId, nodeId } of world.reviews.filter(review => expected(review.write))) {
      if (!gone.has(nodeId) && !stranded.get(nodeId)?.has(device.id) && !rows(device, 'SELECT 1 FROM review_log WHERE op_id = ?', opId).length) {
        problems.push(`not lost: ${device.id} no longer holds a review of ${nodeId}`);
      }
    }
  }
  return problems;
}

const TOUCHES_READING = new Set(['reading', 'undo', 'structure', 'purge']);

/** An undo that no other change raced or followed must be what every device now shows. */
function reverted(world: SimWorld) {
  const problems: string[] = [];
  for (const undo of world.writes.filter(write => write.kind === 'undo' && !world.purged.has(write.nodeId) && expected(write))) {
    const rival = world.writes.some(write => write.id !== undo.id && write.nodeId === undo.nodeId
      && TOUCHES_READING.has(write.kind) && !undo.seen!.has(write.id));
    if (rival) continue;
    for (const device of world.devices.filter(isMember)) {
      const shown = storedReading(device, undo.nodeId);
      if (!sameReading(shown, undo.reading!)) {
        problems.push(`no revert: ${device.id} shows ${JSON.stringify(shown)} for ${undo.nodeId} after its undo`);
      }
    }
  }
  for (const device of world.devices.filter(isMember)) {
    for (const id of world.purged) {
      if (rows(device, 'SELECT 1 FROM nodes WHERE id = ?', id).length) {
        problems.push(`no revert: ${device.id} brought back permanently deleted ${id}`);
      }
    }
  }
  return problems;
}

/**
 * A phone stamps how it checked an anchor against text it received and never publishes that stamp, so the stamps are
 * not compared while a phone's row still waits to be published.
 */
function comparable(entries: readonly (readonly [SimDevice, Record<string, unknown> | undefined])[]) {
  const unpublished = entries.some(([device, row]) => !device.desktop && row?.sync_dirty);
  return entries.map(([, row]) => {
    if (!row) return row;
    const local = unpublished ? ['sync_dirty', 'anchor_resolution_status', 'anchor_source_version_id'] : ['sync_dirty'];
    return Object.fromEntries(Object.entries(row).filter(([column]) => !local.includes(column)));
  });
}

function different(world: SimWorld, stranded: StrandedNodes) {
  const [first, ...rest] = world.devices.filter(isMember);
  const expected = simDigest(first!);
  const problems: string[] = [];
  for (const device of rest) {
    const actual = simDigest(device);
    // A stuck node's reading and reviews are stuck with it.
    const settled = (entries: unknown) => (entries as { node_id?: string }[]).filter(({ node_id: id }) =>
      !id || !(stranded.get(id)?.has(device.id) || stranded.get(id)?.has(first!.id)));
    for (const part of ['reading', 'review', 'reviewLog', ...STATE_PARTS] as const) {
      const nodeRows = part === 'reading' || part === 'review' || part === 'reviewLog';
      const [mine, theirs] = nodeRows ? [settled(expected[part]), settled(actual[part])] : [expected[part], actual[part]];
      if (JSON.stringify(theirs) !== JSON.stringify(mine)) {
        problems.push(`same content: ${part} differs between ${first!.id} and ${device.id}`);
      }
    }
    for (const id of new Set([...Object.keys(expected.nodes), ...Object.keys(actual.nodes)])) {
      if (stranded.get(id)?.has(device.id) || stranded.get(id)?.has(first!.id)) continue;
      const [left, right] = comparable([[first!, expected.nodes[id]], [device, actual.nodes[id]]]);
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        problems.push(`same content: ${id} is ${JSON.stringify(left)} on ${first!.id}, ${JSON.stringify(right)} on ${device.id}`);
      }
    }
  }
  return problems;
}

/** `stranded` holds what a known defect left differing; only the stuck phone is let off for those nodes. */
export function brokenInvariants(world: SimWorld, stranded: StrandedNodes = new Map()) {
  return [...different(world, stranded), ...lost(world, stranded), ...reverted(world), ...stateProblems(world),
    ...historyOf(world).residue];
}
