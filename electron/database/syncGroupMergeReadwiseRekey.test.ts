// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { bodyPartNodeId } from '../../lib/core/database/bodyPartitionIdentity.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { stableReadwiseAnnotationNodeId, stableReadwiseEpubNodeId } from '../../lib/core/readwise/readwiseApiImport.js';
import { buildReadwiseExternalDocumentId } from '../../lib/core/readwise/readwiseExternalReference.js';
import {
  readwiseAnnotationNodeIdFor,
  readwiseExternalDocumentIdFor,
  readwiseSourceFingerprintFor
} from '../../lib/core/readwise/readwiseRemoteNodeIds.js';
import { readFramedSyncObjectPayload } from '../../lib/core/sync/framedSyncObjectStatePayload.js';
import { bindParentOrderWriterWithDbPort } from '../../lib/core/sync/parentOrderWriter.js';
import { rekeyReadwiseBeforeMerge } from '../../lib/core/sync/syncGroupMergeReadwiseRekey.js';
import {
  loadReadwiseConnectionRef,
  loadReadwiseRekeyTable,
  parseReadwiseRekeyTable
} from '../../lib/core/sync/syncGroupMergeReadwiseTable.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { restoreFixture, type RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { writeSettingRecord } from './settingRecords.js';
import { apply, before, mergeFixture, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => { fixture = await mergeFixture(); });
afterEach(() => fixture.close());

const highlight = (ref: string, id = 'h1') => stableReadwiseAnnotationNodeId(ref, id);

function connect(peer: RestorePeer, connectionRef: string) {
  const value = JSON.stringify({ connectionRef, createdAt: before(0), updatedAt: before(0), version: 1 });
  if (!peer.desktop) {
    peer.sqlite.prepare(`INSERT INTO setting_records (key, scope, platform, form_factor, host_name, value_json, content_hash,
      updated_at) VALUES ('readwise_remote_source', 'user_space', '', '', '', ?, 'hash', ?)`).run(value, before(0));
    return;
  }
  writeSettingRecord(createBetterSqlite3Driver(peer.sqlite),
    { key: 'readwise_remote_source', valueJson: value, updatedAt: before(0) });
  peer.sqlite.prepare("INSERT OR REPLACE INTO settings (key, value, updated_at) VALUES ('readwise_remote_source', ?, 'now')")
    .run(value);
}

async function record(peer: RestorePeer, ref: string, documentId: string, rootId: string, highlightIds: string[]) {
  const fingerprint = readwiseSourceFingerprintFor(ref, documentId);
  const annotations = highlightIds.map((remoteId) => ({ kind: 'highlight', nodeId: highlight(ref, remoteId), remoteId }));
  peer.sqlite.prepare(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name,
    source_locator, first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id, remote_provider,
    remote_connection_ref, remote_document_id, remote_annotations_json, remote_import_state_json)
    VALUES (?, 'desktop_text_file', 'html', 'a.html', 'readwise', ?, ?, 'body', ?, 'readwise', ?, ?, ?, ?)`)
    .run(fingerprint, before(0), before(0), rootId, ref, documentId, JSON.stringify(annotations),
      JSON.stringify({ annotations }));
  const payload = await readFramedSyncObjectPayload(peer.db, { objectType: 'import_source', globalId: fingerprint });
  peer.sqlite.prepare(`INSERT INTO sync_object_state (object_type, object_id, state_seq, content_hash,
    last_modified_by_host_name, updated_at, sync_dirty) VALUES ('import_source', ?, (SELECT COALESCE(MAX(state_seq), 0) + 1 FROM sync_object_state), ?, ?, ?, 1)`)
    .run(fingerprint, computeSyncContentHash('import_source', JSON.parse(payload!)), peer.id, before(1));
}

function review(peer: RestorePeer, nodeId: string) {
  peer.sqlite.prepare(`INSERT INTO review_log (id, op_id, host_name, node_id, grade, scheduler_version, reviewed_at)
    VALUES (?, ?, ?, ?, 3, 'v1', ?)`).run(`${peer.id}-${nodeId}`, `${peer.id}-op-${nodeId}`, peer.id, nodeId, before(3));
}

/** One article imported by one library, with a highlight, a cloze the user made on it and a review. */
async function article(peer: RestorePeer, ref: string, topicId: string, body = 'Article') {
  const topic = version(topicId, `${topicId}-v`, undefined, { body });
  await apply(peer, topic);
  await apply(peer, version(highlight(ref), `${topicId}-h`, undefined, { body: 'Quote', parentId: topicId }));
  await record(peer, ref, 'doc', topicId, ['h1']);
}

async function rekey(index = false) {
  const table = parseReadwiseRekeyTable(JSON.stringify(await loadReadwiseRekeyTable(fixture.group.db)));
  await fixture.joiner.db.transaction((tx) => rekeyReadwiseBeforeMerge(tx, table!, { index }));
}

const ids = (peer: RestorePeer, sql: string) => peer.sqlite.prepare(sql).pluck().all() as string[];
const parentOf = (peer: RestorePeer, id: string) =>
  peer.sqlite.prepare('SELECT parent_id FROM nodes WHERE id = ?').pluck().get(id);

it('derives the same identities as the desktop importer', () => {
  expect(readwiseAnnotationNodeIdFor('ref', 'h1')).toBe(stableReadwiseAnnotationNodeId('ref', 'h1'));
  expect(readwiseExternalDocumentIdFor('ref', 'doc')).toBe(buildReadwiseExternalDocumentId('ref', 'doc'));
});

describe.each(STARTERS)('Readwise copies on a merging join, rounds started by the %s', (starter) => {
  beforeEach(() => { connect(fixture.group, 'group-ref'); connect(fixture.joiner, 'joiner-ref'); });

  it('combines one article, keeping the cloze and both review records', async () => {
    await article(fixture.group, 'group-ref', 'g-topic');
    await article(fixture.joiner, 'joiner-ref', 'j-topic');
    await apply(fixture.joiner, version('cloze', 'cloze-v', undefined,
      { body: 'Cloze', parentId: highlight('joiner-ref') }));
    review(fixture.group, highlight('group-ref'));
    review(fixture.joiner, highlight('joiner-ref'));

    await rekey();
    fixture.merge();
    const nodes = await fixture.sync(starter);
    await fixture.syncObjects(starter, 'review_log', 'import_source');

    expect(Object.keys(nodes)).not.toContain('j-topic');
    expect(Object.keys(nodes)).not.toContain(highlight('joiner-ref'));
    for (const peer of [fixture.joiner, fixture.group]) {
      expect(parentOf(peer, 'cloze')).toBe(highlight('group-ref'));
      expect(parentOf(peer, highlight('group-ref'))).toBe('g-topic');
      expect(ids(peer, 'SELECT remote_connection_ref FROM import_sources')).toEqual(['group-ref']);
      expect(ids(peer, `SELECT host_name FROM review_log WHERE node_id = '${highlight('group-ref')}' ORDER BY 1`))
        .toEqual(['source', 'target']);
      expect(ids(peer, 'SELECT node_id FROM node_sync_tombstones')).toEqual([]);
    }
  });

  it('hands the group an article only the joining device had, under the group connection', async () => {
    await article(fixture.group, 'group-ref', 'g-topic');
    await article(fixture.joiner, 'joiner-ref', 'j-topic');
    await apply(fixture.joiner, version('only', 'only-v', undefined, { body: 'Only here' }));
    await record(fixture.joiner, 'joiner-ref', 'extra', 'only', []);

    await rekey();
    fixture.merge();
    await fixture.sync(starter);
    await fixture.syncObjects(starter, 'import_source');

    expect(ids(fixture.group, "SELECT source_fingerprint FROM import_sources WHERE remote_document_id = 'extra'"))
      .toEqual([readwiseSourceFingerprintFor('group-ref', 'extra')]);
  });

  it('leaves another account as it is', async () => {
    await article(fixture.group, 'group-ref', 'g-topic');
    await apply(fixture.joiner, version('only', 'only-v', undefined, { body: 'Only here' }));
    await record(fixture.joiner, 'joiner-ref', 'extra', 'only', []);

    await rekey();

    expect(ids(fixture.joiner, 'SELECT remote_connection_ref FROM import_sources')).toEqual(['joiner-ref']);
  });
});

it('matches book chapters by their titles and can run again', async () => {
  connect(fixture.group, 'group-ref');
  connect(fixture.joiner, 'joiner-ref');
  for (const [peer, ref, root] of [[fixture.group, 'group-ref', 'g-book'], [fixture.joiner, 'joiner-ref', 'j-book']] as const) {
    await apply(peer, version(root, `${root}-v`, undefined, { body: 'Book' }));
    const chapter = version(stableReadwiseEpubNodeId(ref, 'doc', 'mark'), `${root}-c`, undefined,
      { body: 'Chapter', parentId: root });
    chapter.snapshot.title = 'One';
    await apply(peer, chapter);
    await record(peer, ref, 'doc', root, []);
  }

  await rekey();
  await rekey();

  const chapterId = stableReadwiseEpubNodeId('group-ref', 'doc', 'mark');
  expect(parentOf(fixture.joiner, chapterId)).toBe('g-book');
  expect(ids(fixture.joiner, "SELECT id FROM nodes WHERE id IN ('j-book', 'g-book')")).toEqual(['g-book']);
});

it('renames a document the joining device only listed', async () => {
  connect(fixture.group, 'group-ref');
  connect(fixture.joiner, 'joiner-ref');
  await article(fixture.group, 'group-ref', 'g-topic');
  const oldId = readwiseExternalDocumentIdFor('joiner-ref', 'doc');
  fixture.joiner.sqlite.prepare(`INSERT INTO external_documents (document_id, folder_id, relative_path, file_name,
    extension, source_size_bytes, source_modified_at, source_modified_ms, content_hash, title, content, reference_kind,
    reference_json, indexed_at, created_at, updated_at)
    VALUES (?, 'readwise', 'a.html', 'a.html', 'html', 1, ?, 1, 'hash', 'Listed', 'Listed', 'readwise_remote', ?, ?, ?, ?)`)
    .run(oldId, before(0), JSON.stringify({ connection_ref: 'joiner-ref', remote_document_id: 'doc' }),
      before(0), before(0), before(0));

  await rekey();

  const newId = readwiseExternalDocumentIdFor('group-ref', 'doc');
  expect(ids(fixture.joiner, 'SELECT document_id FROM external_documents')).toEqual([newId]);
  expect(ids(fixture.joiner, "SELECT object_id FROM sync_object_state WHERE object_type = 'external_document'"))
    .toEqual([newId]);
});

it('renames the same way in a phone database', async () => {
  const peers = await restoreFixture();
  try {
    const phone = await peers.companionPeer('phone');
    await bindParentOrderWriterWithDbPort(phone.db, { deviceAnchor: phone.id, libraryPath: phone.file });
    connect(fixture.group, 'group-ref');
    connect(phone, 'joiner-ref');
    await article(fixture.group, 'group-ref', 'g-topic');
    await article(phone, 'joiner-ref', 'j-topic');
    review(phone, highlight('joiner-ref'));

    const table = await loadReadwiseRekeyTable(fixture.group.db);
    await phone.db.transaction((tx) => rekeyReadwiseBeforeMerge(tx, table!, { index: false }));

    expect(parentOf(phone, highlight('group-ref'))).toBe('g-topic');
    expect(ids(phone, "SELECT id FROM nodes WHERE id = 'j-topic'")).toEqual([]);
    expect(ids(phone, 'SELECT node_id FROM review_log')).toEqual([highlight('group-ref')]);
    expect(ids(phone, 'SELECT remote_connection_ref FROM import_sources')).toEqual(['group-ref']);
    expect(await loadReadwiseConnectionRef(phone.db)).toBe('group-ref');
  } finally {
    await peers.close();
  }
});

it('keeps a long body whole and keeps lists pointing at the renamed items', async () => {
  connect(fixture.group, 'group-ref');
  connect(fixture.joiner, 'joiner-ref');
  await article(fixture.group, 'group-ref', 'g-topic');
  await article(fixture.joiner, 'joiner-ref', 'j-topic');
  await apply(fixture.joiner, version(bodyPartNodeId('j-topic', 1), 'part-v', undefined,
    { body: 'Rest of the body', parentId: 'j-topic' }));
  const list = version('list', 'list-v', undefined, { body: 'List' });
  list.snapshot.manual_child_order = JSON.stringify([highlight('joiner-ref'), 'j-topic']);
  await apply(fixture.joiner, list);

  await rekey();

  expect(parentOf(fixture.joiner, bodyPartNodeId('g-topic', 1))).toBe('g-topic');
  expect(ids(fixture.joiner, "SELECT manual_child_order FROM nodes WHERE id = 'list'"))
    .toEqual([JSON.stringify([highlight('group-ref'), 'g-topic'])]);
});

it('ignores a table it cannot read', () => {
  expect(parseReadwiseRekeyTable('{"version":2}')).toBeNull();
  expect(parseReadwiseRekeyTable('nonsense')).toBeNull();
});
