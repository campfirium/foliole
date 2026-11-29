// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { ASSISTANT_THREAD_INDEX_SCHEMA_STATEMENTS } from '../../lib/core/database/assistantThreadIndexSchemaStatements.js';
import { createManualVirtualNodeFilter } from '../../lib/core/nodes/virtualNodeFilter.js';
import { bindParentOrderWriterWithDbPort } from '../../lib/core/sync/parentOrderWriter.js';
import { syncGroupMergeStatements } from '../../lib/core/sync/syncGroupMerge.js';
import { loadRetainedSyncNodeVersionRecords } from '../../lib/core/sync/syncNodeGraph.js';

import { restoreFixture, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { apply, mergeFixture, permanentlyDelete, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

/** A manual index (a Dive and a hand-sorted folder keep their members in the same column). */
function list(versionId: string, members: string[], parent?: ReturnType<typeof version>) {
  const record = version('list', versionId, parent, { folder: true, body: '' });
  record.snapshot.virtual_filter = JSON.stringify(createManualVirtualNodeFilter());
  record.snapshot.manual_child_order = JSON.stringify(members);
  return record;
}

function members(peer: RestorePeer, title = 'list') {
  const stored = peer.sqlite.prepare('SELECT manual_child_order FROM nodes WHERE title = ?').pluck().get(title);
  return JSON.parse(stored as string) as string[];
}

function idOf(peer: RestorePeer, title: string) {
  return peer.sqlite.prepare('SELECT id FROM nodes WHERE title = ?').pluck().get(title) as string;
}

describe.each(STARTERS)('member lists follow the kept copy, rounds started by the %s', (starter) => {
  async function shared() {
    const topic = version('topic', 'topic-base');
    const other = version('other', 'other-base');
    const base = list('list-base', ['topic', 'other']);
    await fixture.share(topic, other, base);
    return base;
  }

  it('puts the copy in the place the original had', async () => {
    await shared();
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    await fixture.sync(starter);

    const keptId = idOf(fixture.joiner, 'topic');
    expect(keptId).not.toBe('topic');
    expect(members(fixture.joiner)).toEqual([keptId, 'other']);
    expect(members(fixture.group)).toEqual([keptId, 'other']);
  });

  it('rewrites a list that arrives after the copy was made', async () => {
    const base = await shared();
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();
    await fixture.sync(starter);

    await apply(fixture.joiner, list('late-list', ['topic'], base));

    expect(members(fixture.joiner)).toEqual([idOf(fixture.joiner, 'topic')]);
  });

  it('keeps a member the group added meanwhile', async () => {
    const base = await shared();
    await apply(fixture.group, version('extra', 'extra-base'),
      list('group-list', ['topic', 'other', 'extra'], base));
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    await fixture.sync(starter);

    const expected = [idOf(fixture.joiner, 'topic'), 'other', 'extra'].sort();
    expect(members(fixture.joiner).sort()).toEqual(expected);
    expect(members(fixture.group).sort()).toEqual(expected);
  });

  it('keeps pointing at the copies when the list is renumbered too', async () => {
    await shared();
    permanentlyDelete(fixture.group, 'topic', 'list');
    fixture.merge();

    await fixture.sync(starter);

    expect(idOf(fixture.joiner, 'list')).not.toBe('list');
    expect(members(fixture.group)).toEqual([idOf(fixture.group, 'topic'), 'other']);
  });
});

function importSource(peer: RestorePeer) {
  peer.sqlite.exec(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name, source_locator,
    first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id)
    VALUES ('source', 'file', 'markdown', 'a', '/a', 'at', 'at', 'print', 'topic')`);
}

function movedImportSource(peer: RestorePeer) {
  return peer.sqlite.prepare(`SELECT s.latest_node_id FROM import_sources s JOIN sync_object_state state
    ON state.object_type = 'import_source' AND state.object_id = s.source_fingerprint AND state.sync_dirty = 1`)
    .pluck().all();
}

function localReferences(peer: RestorePeer) {
  importSource(peer);
  for (const sql of ASSISTANT_THREAD_INDEX_SCHEMA_STATEMENTS) peer.sqlite.exec(sql);
  peer.sqlite.exec(`INSERT INTO incoming_updates VALUES ('update', 'topic', 'file', '/a', 'newer body', 'pending', 'at', 'at');
    INSERT INTO mirror_articles VALUES ('topic', 'a.md', 'at');
    INSERT INTO assistant_thread_index (provider, provider_thread_id, location_type, location_node_id, title, preview,
      created_at, updated_at, last_opened_at) VALUES ('codex', 'thread', 'node', 'topic', 't', 'p', 'at', 'at', 'at');
    INSERT INTO keep_import_items (rule_id, source_path, source_mtime_ms, source_size_bytes, last_node_id,
      last_status, first_seen_at, last_seen_at) VALUES ('rule', '/a', 1, 1, 'topic', 'imported', 'at', 'at')`);
}

describe.each(STARTERS)('device records follow the kept copy, rounds started by the %s', (starter) => {
  it('moves waiting source updates, chats and source records to the copy', async () => {
    await fixture.share(version('topic', 'topic-base'));
    localReferences(fixture.joiner);
    permanentlyDelete(fixture.group, 'topic');
    fixture.merge();

    await fixture.sync(starter);

    const keptId = idOf(fixture.joiner, 'topic');
    const read = (sql: string) => fixture.joiner.sqlite.prepare(sql).pluck().all();
    expect(read('SELECT updated_content FROM incoming_updates WHERE topic_id = (SELECT id FROM nodes WHERE title = \'topic\')'))
      .toEqual(['newer body']);
    expect(read('SELECT article_id FROM mirror_articles')).toEqual([keptId]);
    expect(read('SELECT location_node_id FROM assistant_thread_index')).toEqual([keptId]);
    expect(read('SELECT last_node_id FROM keep_import_items')).toEqual([keptId]);
    expect(movedImportSource(fixture.joiner)).toEqual([keptId]);
  });
});

it('moves the references a phone holds, without the desktop-only records', async () => {
  const root = await restoreFixture();
  try {
    const phone = await root.companionPeer('phone');
    await bindParentOrderWriterWithDbPort(phone.db, { deviceAnchor: 'phone', libraryPath: phone.file });
    const group = root.peer('group');
    const topic = version('topic', 'topic-base');
    for (const peer of [phone, group]) await apply(peer, topic, list('list-base', ['topic']));
    importSource(phone);
    permanentlyDelete(group, 'topic');
    const adoption = { groupId: 'group', libraryEpoch: 'merge-epoch', endpointUrl: 'http://provider.local',
      providerDeviceId: 'group', providerDeviceName: 'group', providerPlatform: 'desktop' };
    for (const statement of syncGroupMergeStatements({ adoption, committedAt: new Date().toISOString(),
      discardedNodeIds: [], conflictTitles: { root: 'C', kept: 'K', discarded: 'D', restored: 'R' } })) {
      phone.sqlite.prepare(statement.sql).run(...statement.params as unknown[]);
    }
    const deleted = group.sqlite.prepare('SELECT version_id FROM node_sync_tombstones').pluck().get() as string;

    await apply(phone, (await loadRetainedSyncNodeVersionRecords(group.db, [deleted])).get(deleted)!);

    const keptId = idOf(phone, 'topic');
    expect(keptId).not.toBe('topic');
    expect(members(phone)).toEqual([keptId]);
    expect(movedImportSource(phone)).toEqual([keptId]);
  } finally { await root.close(); }
});
