// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { applyConvergentSyncNodesWithDbPort } from '../../lib/core/sync/syncNodeConvergence.js';
import type { NativeSyncNodeRecord } from '../../lib/platform/nativeSyncContract.js';

import { requestNodeRound, restoreFixture, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { textBranch } from './topicTextState.testSupport.js';

const HOUR = 60 * 60_000;
const before = (minutes: number) => new Date(Date.now() - HOUR + minutes * 60_000).toISOString();
const afterMerge = () => new Date(Date.now() + HOUR).toISOString();

let fixture: Awaited<ReturnType<typeof restoreFixture>>;
let joiner: RestorePeer;
let group: RestorePeer;
beforeEach(async () => {
  fixture = await restoreFixture();
  joiner = fixture.peer('source');
  group = fixture.peer('target');
});
afterEach(() => fixture.close());

interface Change { body?: string; trashedAt?: string; parentId?: string; folder?: boolean }

function version(nodeId: string, versionId: string, parent?: NativeSyncNodeRecord, change: Change = {}) {
  const body = change.body ?? parent?.body_text ?? `Body ${nodeId}`;
  const record = textBranch(versionId, body, parent, change.trashedAt ?? before(parent ? 2 : 0));
  record.object_id = nodeId;
  record.snapshot = { ...record.snapshot, id: nodeId, title: nodeId, deleted_at: change.trashedAt ?? null,
    parent_id: change.parentId ?? parent?.snapshot.parent_id ?? null,
    kind: change.folder ? 'folder' : parent?.snapshot.kind ?? 'topic' };
  return record;
}

function apply(peer: RestorePeer, ...records: NativeSyncNodeRecord[]) {
  return applyConvergentSyncNodesWithDbPort(peer.db, records, { collectVersionPayloads: false });
}

async function share(...records: NativeSyncNodeRecord[]) {
  for (const record of records) {
    await apply(joiner, record);
    await apply(group, record);
  }
}

function merge() {
  const adoption = { groupId: 'group', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
    providerDeviceId: 'target', providerDeviceName: 'group', providerPlatform: 'desktop' };
  for (const statement of syncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
    discardedNodeIds: [] })) joiner.sqlite.prepare(statement.sql).run(...statement.params as unknown[]);
}

function state(peer: RestorePeer) {
  const rows = peer.sqlite.prepare(`SELECT id, content, deleted_at IS NOT NULL AS trashed FROM nodes
    WHERE id NOT LIKE 'special-%' ORDER BY id`).all() as { id: string; content: string; trashed: number }[];
  return Object.fromEntries(rows.map((row) => [row.id, row.trashed ? 'trashed' : row.content]));
}

async function sync(starter: string) {
  const joinerErrors: string[] = [];
  let settled: string[] = [];
  for (let round = 0; round < 3; round++) {
    settled = [];
    await (starter === 'joining device'
      ? requestNodeRound(joiner, group, settled) : requestNodeRound(group, joiner, settled));
    joinerErrors.push(...settled.filter((error) => !error.startsWith('sync_node_apply_blocked')));
  }
  // A member may refuse once while the other side is still behind; nothing else may fail or keep failing.
  expect(joinerErrors).toEqual([]);
  expect(settled).toEqual([]);
  expect(state(group)).toEqual(state(joiner));
  return state(joiner);
}

const STARTERS = ['joining device', 'group member'];

describe.each(STARTERS)('content trashed before the merge, rounds started by the %s', (starter) => {
  it('brings back an item the group had trashed', async () => {
    const base = version('topic', 'base');
    await share(base);
    await apply(group, version('topic', 'g-trash', base, { trashedAt: before(1) }));
    merge();

    expect(await sync(starter)).toEqual({ topic: 'Body topic' });
  });

  it('keeps the joining edit of an item the group had trashed', async () => {
    const base = version('topic', 'base');
    await share(base);
    await apply(joiner, version('topic', 'j-edit', base, { body: 'Joiner edit' }));
    await apply(group, version('topic', 'g-trash', base, { trashedAt: before(1) }));
    merge();

    expect(await sync(starter)).toEqual({ topic: 'Joiner edit' });
  });

  it('keeps the group edit of an item the joining device had trashed', async () => {
    const base = version('topic', 'base');
    await share(base);
    await apply(joiner, version('topic', 'j-trash', base, { trashedAt: before(1) }));
    await apply(group, version('topic', 'g-edit', base, { body: 'Group edit' }));
    merge();

    expect(await sync(starter)).toEqual({ topic: 'Group edit' });
  });

  it('brings the trashed folder back with the item the group still used', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await share(folder, child);
    await apply(joiner, version('folder', 'folder-trash', folder, { trashedAt: before(1) }),
      version('child', 'child-trash', child, { trashedAt: before(1) }));
    await apply(group, version('child', 'child-edit', child, { body: 'Group edit' }));
    merge();

    expect(await sync(starter)).toEqual({ child: 'Group edit', folder: '' });
  });

  it('brings back only the part of a trashed subtree the joining device held', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await share(folder, child);
    const groupOnly = version('group-only', 'only-base', undefined, { parentId: 'folder' });
    await apply(group, groupOnly);
    await apply(group, version('folder', 'folder-trash', folder, { trashedAt: before(1) }),
      version('child', 'child-trash', child, { trashedAt: before(1) }),
      version('group-only', 'only-trash', groupOnly, { trashedAt: before(1) }));
    merge();

    expect(await sync(starter)).toEqual({ child: 'Body child', folder: '', 'group-only': 'trashed' });
  });
});

describe.each(STARTERS)('deletions that stay, rounds started by the %s', (starter) => {
  it('leaves an item trashed when both sides had trashed it', async () => {
    const base = version('topic', 'base');
    await share(base);
    await apply(joiner, version('topic', 'j-trash', base, { trashedAt: before(1) }));
    const edit = version('topic', 'g-edit', base, { body: 'Group edit' });
    await apply(group, edit);
    await apply(group, version('topic', 'g-trash', edit, { trashedAt: before(3) }));
    merge();

    expect(await sync(starter)).toEqual({ topic: 'trashed' });
  });

  it('keeps a deletion made after the join', async () => {
    const base = version('topic', 'base');
    await share(base);
    merge();
    await apply(group, version('topic', 'g-trash', base, { trashedAt: afterMerge() }));

    expect(await sync(starter)).toEqual({ topic: 'trashed' });
  });

  it('does not bring the built-in sample back', async () => {
    const base = version('welcome-to-foliole', 'base');
    await share(base);
    await apply(group, version('welcome-to-foliole', 'g-trash', base, { trashedAt: before(1) }));
    merge();

    expect(await sync(starter)).toEqual({ 'welcome-to-foliole': 'trashed' });
  });

  it('keeps daily deletion behaviour without a merge', async () => {
    const base = version('topic', 'base');
    await share(base);
    await apply(group, version('topic', 'g-trash', base, { trashedAt: before(1) }));

    expect(await sync(starter)).toEqual({ topic: 'trashed' });
  });
});
