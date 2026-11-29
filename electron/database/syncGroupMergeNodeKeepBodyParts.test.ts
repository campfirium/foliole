// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity.js';
import { bindParentOrderWriterWithDbPort } from '../../lib/core/sync/parentOrderWriter.js';
import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { loadRetainedSyncNodeVersionRecords } from '../../lib/core/sync/syncNodeGraph.js';

import { restoreFixture, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { apply, mergeFixture, permanentlyDelete, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

// A long body continues in child nodes named after their holder, at every level.
const FIRST = bodyPartNodeId('topic', 0);
const SECOND = bodyPartNodeId('topic', 1);
const NESTED = bodyPartNodeId(SECOND, 0);
const SHARED = ['topic', FIRST, SECOND, NESTED];
const BODY = 'first second nested';

function longTopic() {
  return [
    version('topic', 'topic-v', undefined, { body: '' }),
    version(FIRST, 'first-v', undefined, { body: 'first ', parentId: 'topic' }),
    version(SECOND, 'second-v', undefined, { body: 'second ', parentId: 'topic' }),
    version(NESTED, 'nested-v', undefined, { body: 'nested', parentId: SECOND })
  ];
}

async function groupDeletions() {
  permanentlyDelete(fixture.group, ...SHARED);
  const rows = fixture.group.sqlite.prepare('SELECT node_id, version_id FROM node_sync_tombstones').all() as
    Array<{ node_id: string; version_id: string }>;
  const records = await loadRetainedSyncNodeVersionRecords(fixture.group.db, rows.map((row) => row.version_id));
  return SHARED.map((id) => records.get(rows.find((row) => row.node_id === id)!.version_id)!);
}

/** The body as it is read: a node's own text, then its live parts in slot order. */
function body(peer: RestorePeer, nodeId: string): string {
  const own = peer.sqlite.prepare('SELECT content FROM nodes WHERE id = ?').pluck().get(nodeId) as string;
  const prefix = bodyPartNodeId(nodeId, 0).slice(0, -12);
  const parts = peer.sqlite.prepare(`SELECT id FROM nodes WHERE parent_id = ? AND id >= ? AND id < ?
    AND deleted_at IS NULL ORDER BY id`).pluck().all(nodeId, prefix, `${prefix}:`) as string[];
  return own + parts.map((id) => body(peer, id)).join('');
}

function keptTopic(peer: RestorePeer) {
  return peer.sqlite.prepare("SELECT id FROM nodes WHERE title = 'topic'").pluck().get() as string;
}

function expectWholeCopy(peer: RestorePeer, expected = BODY) {
  const kept = keptTopic(peer);
  expect(kept).not.toBe('topic');
  expect(body(peer, kept)).toBe(expected);
  const originals = JSON.stringify(SHARED);
  expect(peer.sqlite.prepare('SELECT id FROM nodes WHERE id IN (SELECT value FROM json_each(?))').all(originals))
    .toEqual([]);
  expect(peer.sqlite.prepare('SELECT COUNT(*) FROM node_sync_tombstones').pluck().get()).toBe(SHARED.length);
  // Each of them exists exactly once, and only the topic is listed among the recovered content.
  expect(peer.sqlite.prepare(`SELECT COUNT(*) FROM nodes WHERE title IN (SELECT value FROM json_each(?))`)
    .pluck().get(originals)).toBe(SHARED.length);
  expect(peer.sqlite.prepare(`SELECT member.value FROM nodes, json_each(nodes.manual_child_order) member`)
    .pluck().all()).toEqual([kept]);
}

const ORDERS = [
  { order: 'in one batch', batches: <T,>(records: T[]) => [records] },
  { order: 'parent first', batches: <T,>(records: T[]) => records.map((record) => [record]) },
  { order: 'child first', batches: <T,>(records: T[]) => [...records].reverse().map((record) => [record]) }
];

describe.each(ORDERS)('a long body deleted by the group, deletions arriving $order', ({ batches }) => {
  it('stays whole in the kept copy', async () => {
    await fixture.share(...longTopic());
    const records = await groupDeletions();
    fixture.merge();

    for (const batch of batches(records)) await apply(fixture.joiner, ...batch);

    expectWholeCopy(fixture.joiner);
    await apply(fixture.joiner, ...records);
    expectWholeCopy(fixture.joiner);
  });
});

it('also carries a part the group never had', async () => {
  await fixture.share(...longTopic());
  await apply(fixture.joiner, version(bodyPartNodeId('topic', 2), 'own-v', undefined,
    { body: ' own', parentId: 'topic' }));
  const records = await groupDeletions();
  fixture.merge();

  await apply(fixture.joiner, ...records);

  const kept = keptTopic(fixture.joiner);
  expect(body(fixture.joiner, kept)).toBe(`${BODY} own`);
  expect(fixture.joiner.sqlite.prepare('SELECT id FROM nodes WHERE id = ?').all(bodyPartNodeId('topic', 2)))
    .toEqual([]);
});

it('stays whole in a phone database', async () => {
  const peers = await restoreFixture();
  try {
    const phone = await peers.companionPeer('phone');
    await bindParentOrderWriterWithDbPort(phone.db, { deviceAnchor: phone.id, libraryPath: phone.file });
    await fixture.share(...longTopic());
    await apply(phone, ...longTopic());
    const records = await groupDeletions();
    const adoption = { groupId: 'group', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
      providerDeviceId: 'target', providerDeviceName: 'group', providerPlatform: 'desktop' };
    for (const statement of syncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
      discardedNodeIds: [], conflictTitles: { root: 'Conflicts', kept: 'Group deleted', discarded: 'Local deleted',
        restored: 'Trash differs' } })) {
      await phone.db.run(statement.sql, statement.params);
    }

    await apply(phone, ...records);

    expectWholeCopy(phone);
  } finally {
    await peers.close();
  }
});
