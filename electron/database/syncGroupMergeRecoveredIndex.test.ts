// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { deleteNodesPermanently } from '../../lib/core/database/nodePermanentDeleteMutations.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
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

function indexes(peer: RestorePeer) {
  const rows = peer.sqlite.prepare(`SELECT id, title, virtual_filter, manual_child_order, deleted_at FROM nodes
    WHERE parent_id = 'special-virtual-root' ORDER BY id`).all() as Array<{ id: string; title: string;
    virtual_filter: string; manual_child_order: string; deleted_at: string | null }>;
  return rows.map((row) => ({ ...row, members: (JSON.parse(row.manual_child_order) as string[]).sort() }));
}

async function trashInGroup(nodeId: string) {
  const base = version(nodeId, `${nodeId}-base`);
  await fixture.share(base);
  await apply(fixture.group, version(nodeId, `${nodeId}-trash`, base, { trashedAt: before(1) }));
}

describe.each(STARTERS)('recovered content index, rounds started by the %s', (starter) => {
  it('lists the copy kept for content the group had permanently deleted', async () => {
    const folder = version('folder', 'folder-base', undefined, { folder: true, body: '' });
    const base = version('topic', 'topic-base', undefined, { parentId: 'folder' });
    await fixture.share(folder, base);
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    const nodes = await fixture.sync(starter);

    const [keptId] = Object.keys(nodes).filter((id) => id !== 'folder');
    expect(nodes).toEqual({ folder: '', [keptId!]: 'Body topic' });
    expect(indexes(fixture.joiner)).toMatchObject([{ title: 'Recovered', members: [keptId], deleted_at: null }]);
    expect(indexes(fixture.group)).toEqual(indexes(fixture.joiner));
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

    expect(indexes(fixture.group)).toMatchObject([{ members: ['child', 'folder'] }]);
  });

  it('lists group content that this device had permanently deleted', async () => {
    await fixture.share(version('topic', 'topic-base'), version('other', 'other-base'));
    permanentlyDelete(fixture.joiner, 'topic');
    fixture.merge();

    expect(await fixture.sync(starter)).toEqual({ other: 'Body other', topic: 'Body topic' });
    expect(indexes(fixture.group)).toMatchObject([{ members: ['topic'] }]);
  });

});

describe.each(STARTERS)('recovered content index upkeep, rounds started by the %s', (starter) => {
  it('creates no index when the merge recovered nothing', async () => {
    await fixture.share(version('topic', 'topic-base'));
    await apply(fixture.group, version('group-own', 'group-own-base'));
    fixture.merge();

    await fixture.sync(starter);

    expect(indexes(fixture.joiner)).toEqual([]);
  });

  it('adds later recoveries without bringing back a member the user removed', async () => {
    await trashInGroup('first');
    const later = version('second', 'second-base');
    await fixture.share(later);
    fixture.merge();
    await fixture.sync(starter);
    fixture.joiner.sqlite.prepare("UPDATE nodes SET manual_child_order = '[]', sync_dirty = 1 WHERE parent_id = ?")
      .run('special-virtual-root');

    await apply(fixture.group, version('second', 'second-trash', later, { trashedAt: before(1) }));
    await fixture.sync(starter);

    expect(indexes(fixture.joiner)).toMatchObject([{ members: ['second'] }]);
  });

  it('stops collecting once the user trashed the index', async () => {
    await trashInGroup('first');
    const later = version('second', 'second-base');
    await fixture.share(later);
    fixture.merge();
    await fixture.sync(starter);
    fixture.joiner.sqlite.prepare("UPDATE nodes SET deleted_at = ?, sync_dirty = 1 WHERE parent_id = ?")
      .run(new Date().toISOString(), 'special-virtual-root');

    await apply(fixture.group, version('second', 'second-trash', later, { trashedAt: before(1) }));
    await fixture.sync(starter);

    expect(indexes(fixture.joiner)).toMatchObject([{ members: ['first'], deleted_at: expect.any(String) }]);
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

    expect(indexes(fixture.joiner)).toMatchObject([{ members: ['source'] }]);
  });
});
