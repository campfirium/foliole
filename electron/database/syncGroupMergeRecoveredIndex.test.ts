// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { validateMoveStructure } from '../../lib/core/database/nodeMoveStructure.js';
import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { ensureSyncSpecialRootNodes } from '../../lib/core/sync/syncSpecialRootNodes.js';
import { writeTopicAlternative } from '../../lib/core/sync/topicAlternativeStore.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { afterMerge, apply, before, mergeFixture, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

function permanentlyDelete(peer: RestorePeer, ...nodeIds: string[]) {
  peer.sqlite.exec("ATTACH DATABASE ':memory:' AS search");
  const driver = createBetterSqlite3Driver(peer.sqlite);
  initializeWorkspaceSearchSidecar({ sqlite: peer.sqlite, driver });
  deleteNodesPermanently(driver, { nodeIds, deletedAt: before(1) });
}

interface Row { id: string; title: string; virtual_filter: string | null; manual_child_order: string | null;
  deleted_at: string | null }

function children(peer: RestorePeer, parentId: string) {
  return peer.sqlite.prepare(`SELECT id, title, virtual_filter, manual_child_order, deleted_at FROM nodes
    WHERE parent_id = ? ORDER BY title, id`).all(parentId) as Row[];
}

/** The conflict folders under the virtual root, each with its reason indexes. */
function conflicts(peer: RestorePeer) {
  return children(peer, 'special-virtual-root').map((root) => ({ ...root,
    groups: children(peer, root.id).map((group) => ({ ...group,
      members: (JSON.parse(group.manual_child_order || '[]') as string[]).sort() })) }));
}

/** Members of every reason index, by index title. */
function indexed(peer: RestorePeer) {
  return Object.fromEntries(conflicts(peer).flatMap((root) => root.groups.map((group) => [group.title, group.members])));
}

function trashFolder(peer: RestorePeer, title: string) {
  peer.sqlite.prepare('UPDATE nodes SET deleted_at = ?, sync_dirty = 1 WHERE title = ?')
    .run(new Date().toISOString(), title);
}

async function trashInGroup(nodeId: string) {
  const base = version(nodeId, `${nodeId}-base`);
  await fixture.share(base);
  await apply(fixture.group, version(nodeId, `${nodeId}-trash`, base, { trashedAt: before(1) }));
}

describe.each(STARTERS)('merge conflict indexes, rounds started by the %s', (starter) => {
  it('lists the copy kept for content the group had permanently deleted', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const base = version('topic', 'topic-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, base);
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    const nodes = await fixture.sync(starter);

    const [keptId] = Object.keys(nodes).filter((id) => id !== 'folder');
    expect(nodes).toEqual({ folder: '', [keptId!]: 'Body topic' });
    expect(conflicts(fixture.joiner)).toMatchObject([{ title: 'Conflicts', virtual_filter: null, deleted_at: null,
      groups: [{ title: 'Group deleted', virtual_filter: expect.any(String), members: [keptId] }] }]);
    expect(conflicts(fixture.group)).toEqual(conflicts(fixture.joiner));
    expect(fixture.group.sqlite.prepare('SELECT parent_id FROM nodes WHERE id = ?').pluck().get(keptId))
      .toBe('folder');
  });

  it('sends the copy together with its pending other body', async () => {
    await fixture.share(version('topic', 'topic-base'));
    await writeTopicAlternative(fixture.joiner.db, { alternative_id: 'pending', node_id: 'topic',
      source_version_id: 'other-version', body_text: 'Other body', body_blob_hash: hashTextBody('Other body'),
      source_host_name: 'elsewhere', created_at: before(0), expires_at: afterMerge(), status: 'available',
      updated_at: before(0), resource_references: '[]', image_sources: null }, true);
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    const [keptId] = Object.keys(await fixture.sync(starter));

    const read = (peer: RestorePeer) => peer.sqlite.prepare(
      'SELECT alternative_id, node_id, body_text, status FROM node_text_alternatives').all();
    expect(read(fixture.group)).toMatchObject([{ node_id: keptId, body_text: 'Other body', status: 'available' }]);
    expect(read(fixture.group)).toEqual(read(fixture.joiner));
  });

  it('lists what came back from the trash, including the folder that came with it', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const child = version('child', 'child-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, child);
    await apply(fixture.joiner, version('folder', 'folder-trash', folder, { trashedAt: before(1) }),
      version('child', 'child-trash', child, { trashedAt: before(1) }));
    await apply(fixture.group, version('child', 'child-edit', child, { body: 'Group edit' }));
    fixture.merge();

    await fixture.sync(starter);

    expect(indexed(fixture.group)).toEqual({ 'Trash differs': ['child', 'folder'] });
  });

  it('lists group content that this device had permanently deleted', async () => {
    await fixture.share(version('topic', 'topic-base'), version('other', 'other-base'));
    permanentlyDelete(fixture.joiner, 'topic');
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ other: 'Body other', topic: 'Body topic' });
    expect(indexed(fixture.group)).toEqual({ 'Local deleted': ['topic'] });
  });

  it('files each reason in its own index under one folder', async () => {
    await trashInGroup('trashed');
    await fixture.share(version('removed', 'removed-base'), version('purged', 'purged-base'));
    permanentlyDelete(fixture.joiner, 'removed');
    permanentlyDelete(fixture.group, 'purged');
    fixture.merge();

    const keptId = Object.keys(await fixture.sync(starter)).find((id) => id.startsWith('node-'))!;

    expect(conflicts(fixture.joiner)).toHaveLength(1);
    expect(indexed(fixture.group)).toEqual({ 'Group deleted': [keptId], 'Local deleted': ['removed'],
      'Trash differs': ['trashed'] });
  });

});

describe.each(STARTERS)('merge conflict index upkeep, rounds started by the %s', (starter) => {
  it('creates no folder when the merge recovered nothing', async () => {
    await fixture.share(version('topic', 'topic-base'));
    await apply(fixture.group, version('group-own', 'group-own-base'));
    fixture.merge();

    await fixture.sync(starter);

    expect(conflicts(fixture.joiner)).toEqual([]);
  });

  it('adds later recoveries without bringing back a member the user removed', async () => {
    await trashInGroup('first');
    const later = version('second', 'second-base');
    await fixture.share(later);
    fixture.merge();
    await fixture.sync(starter);
    fixture.joiner.sqlite.prepare("UPDATE nodes SET manual_child_order = '[]', sync_dirty = 1 WHERE parent_id = ?")
      .run(conflicts(fixture.joiner)[0]!.id);

    await apply(fixture.group, version('second', 'second-trash', later, { trashedAt: before(1) }));
    await fixture.sync(starter);

    expect(indexed(fixture.joiner)).toEqual({ 'Trash differs': ['second'] });
  });

  it.each(['Conflicts', 'Trash differs'])('stops filing once the user trashed "%s"', async (title) => {
    await trashInGroup('first');
    const later = version('second', 'second-base');
    await fixture.share(later);
    fixture.merge();
    await fixture.sync(starter);
    trashFolder(fixture.joiner, title);

    await apply(fixture.group, version('second', 'second-trash', later, { trashedAt: before(1) }));
    await fixture.sync(starter);

    expect(indexed(fixture.joiner)).toEqual({ 'Trash differs': ['first'] });
    expect(conflicts(fixture.joiner)).toHaveLength(1);
  });

  it('moves content to the index of its latest reason', async () => {
    const base = version('topic', 'topic-base');
    await fixture.share(base);
    await apply(fixture.group, version('topic', 'topic-trash', base, { trashedAt: before(1) }));
    fixture.merge();
    await fixture.sync(starter);

    permanentlyDelete(fixture.group, 'topic');
    await fixture.sync(starter);
    await fixture.sync(starter);

    const [keptId] = Object.values(indexed(fixture.joiner)).flat();
    expect(indexed(fixture.joiner)).toEqual({ 'Group deleted': [keptId], 'Trash differs': [] });
    expect(keptId).not.toBe('topic');
  });

  it('lists the source topic of a recovered item', async () => {
    const source = version('source', 'source-base');
    const item = version('item', 'item-base', undefined, { parentId: 'source' });
    item.snapshot.kind = 'item';
    item.snapshot.reveal = 'Answer';
    await fixture.share(source, item);
    await apply(fixture.group, version('item', 'item-trash', item, { trashedAt: before(1) }));
    fixture.merge();

    await fixture.sync(starter);

    expect(indexed(fixture.joiner)).toEqual({ 'Trash differs': ['source'] });
  });
});

describe.each(STARTERS)('merge conflict folder, rounds started by the %s', (starter) => {
  it('refuses to move content into the conflict folder', async () => {
    await trashInGroup('first');
    fixture.merge();
    await fixture.sync(starter);
    const folderId = conflicts(fixture.joiner)[0]!.id;

    expect(() => validateMoveStructure(createBetterSqlite3Driver(fixture.joiner.sqlite), {
      maintainSequentialReading: false, defaultPriority: 5, parentOrders: [],
      nodes: [{ nodeId: 'first', expectedParentNodeId: null, parentNodeId: folderId, updatedAt: before(0) }]
    })).toThrow('invalid_move_parent');
  });

  it('dates the folder when one with the same name already exists', async () => {
    const existing = version('existing', 'existing-base', undefined, { folder: true, body: '',
      parentId: 'special-virtual-root' });
    existing.snapshot.title = 'Conflicts';
    for (const peer of [fixture.joiner, fixture.group]) {
      await ensureSyncSpecialRootNodes(peer.db, [{ nodeId: 'special-virtual-root', referencedAt: before(0) }]);
    }
    await fixture.share(existing);
    await trashInGroup('first');
    fixture.merge();

    await fixture.sync(starter);

    expect(conflicts(fixture.joiner).map((root) => root.title).sort())
      .toEqual(['Conflicts', expect.stringMatching(/^Conflicts \(\d{4}-\d\d-\d\d\)$/)]);
  });
});
