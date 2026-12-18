// @vitest-environment node
import { afterEach, beforeEach, expect, it } from 'vitest';

import { upsertNodeSnapshot } from '../../lib/core/database/nodeMutations.js';
import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { applySyncNodesWithDbPort } from '../../lib/core/sync/syncNodeApplyExecutor.js';
import type { SyncNodeApplyOperation } from '../../lib/core/sync/syncNodeApplyRules.js';
import { loadRetainedSyncNodeVersionRecords } from '../../lib/core/sync/syncNodeGraph.js';
import { writeTopicAlternative } from '../../lib/core/sync/topicAlternativeStore.js';
import { mutateTopicText } from '../../lib/core/sync/topicTextMutation.js';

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
    discardedNodeIds: [], conflictTitles: { root: 'Conflicts', kept: 'Group deleted', discarded: 'Local deleted', restored: 'Trash differs' } })) device.db.prepare(statement.sql).run(...statement.params as unknown[]);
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

it('re-anchors a child checked before a properties-only change of its moved parent', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  merge(device);
  write(device, 'added', 'topic', 'written after joining');
  const checkedOn = device.db.prepare("SELECT current_version_id FROM nodes WHERE id = 'topic'").pluck().get();
  device.driver.transaction((driver) => {
    device.db.prepare(`UPDATE nodes SET anchor_source_version_id = ?, sync_dirty = 1 WHERE id = 'added'`).run(checkedOn);
    flushNodeSyncVersionWithDriver(driver, 'added', 'joining', SEEDED_AT);
    device.db.prepare("UPDATE nodes SET frontmatter = '---\ntags: a\n---\n', sync_dirty = 1 WHERE id = 'topic'").run();
    flushNodeSyncVersionWithDriver(driver, 'topic', 'joining', SEEDED_AT);
  });

  await receive(device, records);

  expect(device.db.prepare(`SELECT version.object_id FROM nodes node
    JOIN node_sync_versions version ON version.version_id = node.anchor_source_version_id
    WHERE node.id = 'added'`).pluck().get()).toBe(keptByTitle(device).topic!.id);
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

const EXPIRES_AT = new Date(Date.now() + 24 * HOUR).toISOString();

function alternative(device: Peer, id: string, change: { status?: 'dismissed'; expiresAt?: string } = {}) {
  const body = change.status ? '' : `other ${id}`;
  return writeTopicAlternative(device.port, { alternative_id: id, node_id: 'topic', source_version_id: 'other-version',
    body_text: body, body_blob_hash: hashTextBody(body), source_host_name: 'elsewhere', created_at: SEEDED_AT,
    expires_at: change.expiresAt ?? EXPIRES_AT, status: change.status ?? 'available', updated_at: SEEDED_AT,
    resource_references: '[]', image_sources: null }, true);
}

function alternatives(device: Peer) {
  return device.db.prepare(`SELECT alternative_id, node_id, body_text, source_host_name, created_at, expires_at, status
    FROM node_text_alternatives ORDER BY alternative_id`).all() as Array<Record<string, string>>;
}

it('carries only the pending other body to the kept copy, with its original deadline', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  await alternative(device, 'pending');
  await alternative(device, 'dismissed', { status: 'dismissed' });
  await alternative(device, 'expired', { expiresAt: SEEDED_AT });
  merge(device);

  await receive(device, records);
  await receive(device, records);

  const keptId = keptByTitle(device).topic!.id;
  expect(alternatives(device)).toEqual([{ alternative_id: expect.not.stringMatching(/^pending$/), node_id: keptId,
    body_text: 'other pending', source_host_name: 'elsewhere', created_at: SEEDED_AT, expires_at: EXPIRES_AT,
    status: 'available' }]);
  expect(device.db.prepare(`SELECT sync_dirty, deleted_at FROM sync_object_state
    WHERE object_type = 'node_text_alternative'`).all()).toEqual([{ sync_dirty: 1, deleted_at: null }]);
});

it('lets the carried body still be chosen after an unversioned copy is saved', async () => {
  const records = await groupDeletions(new Date(Date.now() - HOUR).toISOString());
  const device = mergingDevice();
  await alternative(device, 'pending');
  merge(device);
  device.driver.transaction((driver) => {
    upsertNodeSnapshot(driver, { anchorLink: null, content: 'unsaved', createdAt: SEEDED_AT, hostName: 'joining',
      isTitleManual: true, kind: 'topic', nodeId: 'topic', parentNodeId: 'parent', position: null, reveal: null,
      title: 'topic', updatedAt: SEEDED_AT });
  });
  await receive(device, records);
  const keptId = keptByTitle(device).topic!.id;
  device.driver.transaction((driver) => flushNodeSyncVersionWithDriver(driver, keptId, 'joining', SEEDED_AT));

  await mutateTopicText(device.port, { nodeId: keptId, alternativeId: alternatives(device)[0]?.alternative_id ?? '',
    action: 'promoted', now: new Date().toISOString(), versionId: 'promoted-version', hostName: 'joining' });

  expect(device.db.prepare('SELECT content FROM nodes WHERE id = ?').pluck().get(keptId)).toBe('other pending');
});
