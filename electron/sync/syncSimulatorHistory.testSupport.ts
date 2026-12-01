// Reclaiming history as the production shells do after the group line moves, what that removed, and what a
// permanent deletion or a collection must not leave behind.
import { loadSyncGroupHistoryHorizon } from '../../lib/core/sync/syncGroupCoverageStore.js';
import { collectSyncGroupHistory } from '../../lib/core/sync/syncHistoryCollection.js';

import { remove } from './syncSimulatorMembership.testSupport.js';
import { settleAll } from './syncSimulatorRounds.testSupport.js';
import { isMember, type SimDevice, type SimWorld } from './syncSimulatorWorld.testSupport.js';

const DAY = 24 * 60 * 60_000;

interface History {
  /** Parent links of versions a collection deleted: an edit under one of them is still history, not lost. */
  edges: Map<string, [string, string]>;
  /** Permanently deleted ids each device has already reclaimed. */
  reclaimed: Map<SimDevice, Set<string>>;
  residue: Set<string>;
  totals: { versions: number; tombstones: number; merge: number };
}

const histories = new WeakMap<SimWorld, History>();

export function historyOf(world: SimWorld) {
  let history = histories.get(world);
  if (!history) {
    history = { edges: new Map(), reclaimed: new Map(), residue: new Set(),
      totals: { versions: 0, tombstones: 0, merge: 0 } };
    histories.set(world, history);
  }
  return history;
}

const column = (device: SimDevice, sql: string, ...params: unknown[]) =>
  device.peer.sqlite.prepare(sql).pluck().all(...params) as string[];

const mergeRecords = (device: SimDevice) => column(device, `SELECT key FROM sync_group_metadata
  WHERE key LIKE 'sync\\_group\\_merge%' ESCAPE '\\' ORDER BY key`);

const parentLinks = (device: SimDevice) => new Map((device.peer.sqlite
  .prepare('SELECT version_id, parent_version_id FROM node_sync_version_parents').raw().all() as [string, string][])
  .map(link => [JSON.stringify(link), link]));

const deletions = (device: SimDevice) => column(device, 'SELECT node_id FROM node_sync_tombstones');

/**
 * One production collection on this device. The desktop shell also skips a group line it has already drained; the
 * simulator always scans, so what it requires of a collected library is stricter than production promises at once.
 */
export async function collectHistory(world: SimWorld, device: SimDevice) {
  if (!isMember(device)) return;
  const history = historyOf(world);
  const [links, deleted, merge] = [parentLinks(device), deletions(device), mergeRecords(device).length];
  const collected = await collectSyncGroupHistory(write => device.peer.host.write(write), 'group');
  const released = merge - mergeRecords(device).length;
  if (!collected.versions && !collected.tombstones && !released) return;
  const kept = parentLinks(device);
  for (const [key, link] of links) if (!kept.has(key)) history.edges.set(key, link);
  const left = new Set(deletions(device));
  const reclaimed = history.reclaimed.get(device) ?? new Set<string>();
  for (const id of deleted) if (!left.has(id)) reclaimed.add(id);
  if (!device.desktop) allowUnsentPhonePurges(world, device, deleted.filter(id => !left.has(id)));
  history.reclaimed.set(device, reclaimed);
  history.totals.versions += collected.versions;
  history.totals.tombstones += collected.tombstones;
  history.totals.merge += released;
  world.trace.push(`${device.id} collected ${collected.versions} versions, ${collected.tombstones} deletions, `
    + `${released} merge records`);
}

/**
 * Known defect: a phone dates a permanent deletion by when the note was trashed, so it can reclaim the deletion before
 * any other device has it, and the note then comes back. Only that deletion is no longer expected to hold.
 */
function allowUnsentPhonePurges(world: SimWorld, phone: SimDevice, ids: readonly string[]) {
  const others = world.members.filter(device => device !== phone);
  const heard = (id: string) => others.some(other => deletions(other).includes(id)
    || historyOf(world).reclaimed.get(other)?.has(id));
  for (const write of world.writes) {
    if (write.kind !== 'purge' || write.origin !== phone || write.discarded || !ids.includes(write.nodeId)) continue;
    if (heard(write.nodeId) || !others.some(other => !absent(other, write.nodeId))) continue;
    write.discarded = true;
    world.trace.push(`known defect: ${phone.id} reclaimed its unsent deletion of ${write.nodeId}`);
  }
}

/** The group forgot this deletion, so a merging device that still holds the node adds it again. */
export const forgotDeletion = (world: SimWorld, provider: SimDevice, nodeId: string) =>
  Boolean(historyOf(world).reclaimed.get(provider)?.has(nodeId));

const OWNED_ROWS = [['review_log', 'node_id'], ['node_review', 'node_id'], ['node_reading', 'node_id'],
  ['node_reading_host_state', 'node_id'], ['node_text_alternatives', 'node_id'], ['parent_order_sources', 'parent_id']];

const absent = (device: SimDevice, nodeId: string) => !column(device, 'SELECT id FROM nodes WHERE id = ?', nodeId).length;

/** What a device still holds of a node it no longer has because that node was permanently deleted. */
function residue(world: SimWorld, device: SimDevice) {
  const problems: string[] = [];
  const keeps = (what: string, id: string) => problems.push(`residue: ${device.id} keeps ${what} of deleted ${id}`);
  for (const id of new Set([...deletions(device), ...world.purged])) {
    if (!absent(device, id)) continue;
    for (const [table, key] of OWNED_ROWS) {
      if (column(device, `SELECT 1 FROM ${table} WHERE ${key} = ?`, id).length) keeps(table!, id);
    }
    // A deletion mark may stay until the group is past it; a live child record may not.
    for (const type of column(device, `SELECT object_type FROM sync_object_state WHERE deleted_at IS NULL AND (
      (object_type IN ('node_reading', 'node_open_state', 'node_reading_resume', 'parent_child_order') AND object_id = ?)
      OR (object_type = 'node_text_alternative' AND object_id IN
        (SELECT object_id FROM sync_node_child_owners WHERE node_id = ?)))`, id, id)) keeps(`a live ${type} record`, id);
    if (column(device, `SELECT 1 FROM node_sync_versions WHERE object_id = ? AND (COALESCE(body_text, '') <> ''
      OR (json_type(snapshot_json, '$.content') = 'text' AND json_extract(snapshot_json, '$.content') <> ''))`, id)
      .length) keeps('a version body', id);
  }
  return problems;
}

/** Called when a round left no difference: nothing may then be waiting to be cleaned up. */
export function noteResidue(world: SimWorld, devices: readonly SimDevice[]) {
  for (const device of devices.filter(isMember)) {
    for (const problem of residue(world, device)) historyOf(world).residue.add(problem);
  }
}

/** A phone leaves without telling, and a listed member holds the group line until it expires or is removed. */
async function removeAbsentMembers(world: SimWorld) {
  for (const target of world.devices.filter(device => !isMember(device))) {
    const by = world.members.find(device => device.desktop && column(device, `SELECT 1 FROM sync_group_devices
      WHERE device_identity_key = ? AND state = 'active'`, target.peer.deviceId).length);
    if (by) await remove(world, by, target);
  }
}

/** After the last collection everything before `until` that the group line covers must be gone. */
async function collectedProblems(world: SimWorld, device: SimDevice, until: string) {
  const line = await loadSyncGroupHistoryHorizon(device.peer.db, 'group');
  // With one member left there is no group line, and nothing is collected.
  if (!line && world.members.length < 2) {
    world.trace.push(`${device.id} has no group line to check`);
    return [];
  }
  if (!line || line <= until) return [`history: the group line of ${device.id} is ${line}, not past ${until}`];
  const problems = column(device, `SELECT node_id FROM node_sync_tombstones tomb WHERE deleted_at < ?
    AND NOT EXISTS (SELECT 1 FROM nodes WHERE id = tomb.node_id)`, line)
    .map(id => `history: ${device.id} did not reclaim the deletion of ${id}`);
  problems.push(...mergeRecords(device).map(key => `history: ${device.id} kept merge record ${key}`));
  for (const id of historyOf(world).reclaimed.get(device) ?? []) {
    if (!absent(device, id)) continue;
    for (const [table, where] of [['node_sync_versions', 'object_id = ?'], ['node_sync_tombstones', 'node_id = ?'],
      ['sync_object_state', `object_type = 'node' AND object_id = ?`]]) {
      if (column(device, `SELECT 1 FROM ${table} WHERE ${where}`, id).length) {
        problems.push(`history: ${device.id} holds ${table} of reclaimed ${id} again`);
      }
    }
  }
  return problems;
}

/** Lets the group line pass everything done so far, collects everywhere and says what should not be left. */
export async function settleAndCollect(world: SimWorld) {
  const until = world.at(world.members[0]!);
  await removeAbsentMembers(world);
  world.trace.push('three days pass');
  world.wait(3 * DAY);
  await settleAll(world);
  await settleAll(world);
  for (const device of world.members) await collectHistory(world, device);
  const problems: string[] = [];
  for (const device of world.members) {
    problems.push(...await collectedProblems(world, device, until), ...residue(world, device));
  }
  return problems;
}
