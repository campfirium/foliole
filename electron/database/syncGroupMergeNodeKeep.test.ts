// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import type { SyncNodeApplyOperation } from '../../lib/core/sync/syncNodeApplyRules.js';
import { loadRetainedSyncNodeVersionRecords } from '../../lib/core/sync/syncNodeGraph.js';

import { flushNodeSyncVersionWithDriver } from './nodeSyncVersionFromDriver.js';
import { closeLibraries, createPeer, joinPeers, startLibraries, type Peer } from './syncLibrary.testSupport.js';

beforeEach(startLibraries);
afterEach(closeLibraries);

const SEEDED_AT = '2026-09-30T00:00:00.000Z';
const HOUR = 60 * 60_000;

function write(peer: Peer, nodeId: string, parentNodeId: string | null, content: string,
  kind: 'topic' | 'folder' = 'topic') {
  peer.driver.transaction((driver) => {
    upsertNodeSnapshot(driver, { anchorLink: null, content, createdAt: SEEDED_AT, hostName: peer.name,
      isTitleManual: true, kind, nodeId, parentNodeId, position: null, reveal: null, title: nodeId,
      updatedAt: SEEDED_AT });
    flushNodeSyncVersionWithDriver(driver, nodeId, peer.name, SEEDED_AT);
  });
}

function seed(peer: Peer) {
  write(peer, 'parent', null, '', 'folder');
  write(peer, 'topic', 'parent', `${peer.name} topic`);
  write(peer, 'extract', 'topic', `${peer.name} extract`);
}

/** The records a group member sends for subtrees it permanently deleted. */
async function groupDeletions(deletedAt: string) {
  const group = createPeer('group');
  seed(group);
  group.db.exec("ATTACH DATABASE ':memory:' AS search");
  initializeWorkspaceSearchSidecar({ sqlite: group.db, driver: group.driver });
  deleteNodesPermanently(group.driver, { nodeIds: ['parent', 'topic', 'extract'], deletedAt });
  const rows = group.db.prepare('SELECT node_id, version_id FROM node_sync_tombstones').all() as
    Array<{ node_id: string; version_id: string }>;
  const records = await loadRetainedSyncNodeVersionRecords(group.port, rows.map((row) => row.version_id));
  return ['parent', 'topic', 'extract'].map((id) => records.get(rows.find((row) => row.node_id === id)!.version_id)!);
}

function mergingDevice() {
  const device = createPeer('joining');
  seed(device);
  joinPeers(device);
  device.db.prepare(`INSERT INTO review_log (id, op_id, host_name, node_id, grade, scheduler_version, reviewed_at)
    VALUES ('review-1', 'op-1', 'joining', 'topic', 3, 'v1', ?)`).run(SEEDED_AT);
  return device;
}

function merge(device: Peer) {
  const adoption = { groupId: 'group', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
    providerDeviceId: 'provider', providerDeviceName: 'group', providerPlatform: 'desktop' };
  for (const statement of syncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
    discardedNodeIds: [], recoveredIndexTitle: 'Recovered' })) device.db.prepare(statement.sql).run(...statement.params as unknown[]);
}

function receive(device: Peer, records: Awaited<ReturnType<typeof groupDeletions>>,
  operation?: SyncNodeApplyOperation) {
  return applySyncNodesWithDbPort(device.port, records,
    { enqueueSearchInvalidations: false, ...(operation ? { operation } : {}) });
}

interface NodeRow {
  id: string; parent_id: string | null; title: string; content: string; current_version_id: string | null;
}

function nodes(device: Peer) {
  return device.db.prepare(`SELECT id, parent_id, title, content, current_version_id FROM nodes
    WHERE id NOT LIKE 'special-%' ORDER BY title, id`).all() as NodeRow[];
}

function keptByTitle(device: Peer) {
  return Object.fromEntries(nodes(device).map((row) => [row.title, row]));
}

async function expectKeptCopies(device: Peer, titles = ['extract', 'parent', 'topic']) {
  const kept = keptByTitle(device);
  expect(Object.keys(kept).sort()).toEqual(titles);
  for (const row of Object.values(kept)) {
    expect(['parent', 'topic', 'extract']).not.toContain(row.id);
    expect(row.current_version_id).toBeTruthy();
    expect(device.db.prepare(`SELECT sync_dirty, deleted_at FROM sync_object_state
      WHERE object_type = 'node' AND object_id = ?`).get(row.id)).toEqual({ sync_dirty: 1, deleted_at: null });
  }
  expect(device.db.prepare('SELECT node_id FROM node_sync_tombstones ORDER BY node_id').pluck().all())
    .toEqual(['extract', 'parent', 'topic']);
  return kept;
}

it.each([
  { order: 'in one batch', batches: (records: unknown[]) => [records] },
  { order: 'parent first', batches: (records: unknown[]) => records.map((record) => [record]) },
  { order: 'child first', batches: (records: unknown[]) => [...records].reverse().map((record) => [record]) }
])('keeps deleted subtrees under new identities when deletions arrive $order', async ({ batches }) => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  merge(device);

  for (const batch of batches(records)) await receive(device, batch as typeof records);

  const kept = await expectKeptCopies(device);
  expect(kept.parent!.parent_id).toBeNull();
  expect(kept.topic).toMatchObject({ content: 'joining topic', parent_id: kept.parent!.id });
  expect(kept.extract).toMatchObject({ content: 'joining extract', parent_id: kept.topic!.id });
  expect(device.db.prepare('SELECT node_id, grade, op_id FROM review_log').all())
    .toEqual([{ node_id: kept.topic!.id, grade: 3, op_id: expect.not.stringMatching(/^op-1$/) }]);
  expect(device.db.prepare('SELECT node_id FROM node_review').pluck().all()).toEqual([kept.topic!.id]);

  await receive(device, records);
  expect(keptByTitle(device)).toEqual(kept);
});

it('moves content added after the join under the kept parent', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  merge(device);
  write(device, 'added', 'topic', 'written after joining');

  await receive(device, records);

  const kept = keptByTitle(device);
  expect(kept.added).toMatchObject({ id: 'added', parent_id: kept.topic!.id });
  expect(kept.topic!.id).not.toBe('topic');
});

it('keeps edits that have no version yet', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  merge(device);
  device.db.prepare("UPDATE nodes SET content = 'unsaved ' || id, sync_dirty = 1 WHERE id IN ('topic', 'extract')").run();

  await receive(device, records);

  const kept = keptByTitle(device);
  expect(kept.topic).toMatchObject({ content: 'unsaved topic', parent_id: kept.parent!.id, current_version_id: null });
  expect(kept.extract).toMatchObject({ content: 'unsaved extract', parent_id: kept.topic!.id });
  device.driver.transaction((driver) => {
    for (const row of [kept.topic!, kept.extract!]) flushNodeSyncVersionWithDriver(driver, row.id, 'joining', SEEDED_AT);
  });
  expect(keptByTitle(device).extract!.current_version_id).toBeTruthy();
});

it.each([
  { name: 'the deletion happened after the join', age: HOUR, merged: true },
  { name: 'this device never merged', age: -HOUR, merged: false },
  { name: 'a local mutation applies the deletion', age: -HOUR, merged: true, operation: 'local_mutation' as const }
])('deletes normally when $name', async ({ age, merged, operation }) => {
  const records = await groupDeletions(new Date(Date.now() + age).toISOString());
  const device = mergingDevice();
  if (merged) merge(device);

  await receive(device, records, operation);

  expect(nodes(device)).toEqual([]);
});

it('still keeps a node the merge had brought out of the trash', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  merge(device);
  device.db.prepare(`UPDATE sync_group_metadata SET value = '{"restored":true}'
    WHERE key LIKE 'sync_group_merge_node:%'`).run();

  await receive(device, records);

  await expectKeptCopies(device);
});
