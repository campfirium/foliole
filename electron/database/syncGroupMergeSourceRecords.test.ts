// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { retireExternalDocument } from '../../lib/core/database/externalDocumentRetirement.js';
import { recordImportSourceDeletionSync } from '../../lib/core/database/importPipelineRecords.js';
import { computeSyncContentHash } from '../../lib/core/database/syncState.js';
import { hashTextBody } from '../../lib/core/database/textBodyHash.js';
import { readFramedSyncObjectPayload } from '../../lib/core/sync/framedSyncObjectStatePayload.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import type { RestorePeer } from './requestSyncRestoreRecovery.testSupport.js';
import { afterMerge, before, mergeFixture, STARTERS, version } from './syncGroupMerge.testSupport.js';

let fixture: Awaited<ReturnType<typeof mergeFixture>>;
beforeEach(async () => {
  fixture = await mergeFixture();
  await fixture.share(version('topic', 'base'));
});
afterEach(() => fixture.close());

const ID = 'readwise-reader-import-books:Book.md';
type Kind = 'import_source' | 'external_document';

async function publish(peer: RestorePeer, kind: Kind, at: string) {
  const payload = await readFramedSyncObjectPayload(peer.db, { objectType: kind, globalId: ID });
  peer.sqlite.prepare(`INSERT INTO sync_object_state (object_type, object_id, state_seq, content_hash,
    last_modified_by_host_name, updated_at, sync_dirty) VALUES (?, ?, 99, ?, ?, ?, 1)`)
    .run(kind, ID, computeSyncContentHash(kind, JSON.parse(payload!)), peer.id, at);
}

const KINDS = {
  import_source: {
    async add(peer: RestorePeer, at: string) {
      peer.sqlite.prepare(`INSERT INTO import_sources (source_fingerprint, provider, source_kind, source_name,
        source_locator, first_imported_at, last_imported_at, last_content_fingerprint, latest_node_id)
        VALUES (?, 'manual', 'markdown', 'Book.md', '/Book.md', ?, ?, 'body', 'topic')`).run(ID, at, at);
      await publish(peer, 'import_source', at);
    },
    remove(peer: RestorePeer, at: string) {
      peer.sqlite.prepare('DELETE FROM import_sources WHERE source_fingerprint = ?').run(ID);
      recordImportSourceDeletionSync(createBetterSqlite3Driver(peer.sqlite), ID, at);
    },
    live: (peer: RestorePeer) =>
      peer.sqlite.prepare('SELECT COUNT(*) FROM import_sources WHERE source_fingerprint = ?').pluck().get(ID) === 1
  },
  external_document: {
    async add(peer: RestorePeer, at: string) {
      peer.sqlite.prepare(`INSERT INTO external_documents (document_id, folder_id, relative_path, file_name,
        extension, source_size_bytes, source_modified_at, source_modified_ms, content_hash, title, body_blob_hash,
        content, indexed_at, is_present, reference_kind, created_at, updated_at)
        VALUES (?, 'readwise-reader-import-books', 'Book.md', 'Book.md', 'md', 4, ?, 1, 'body', 'Book', ?, 'Body',
          ?, 1, 'local_path', ?, ?)`).run(ID, at, hashTextBody('Body'), at, at, at);
      await publish(peer, 'external_document', at);
    },
    remove(peer: RestorePeer, at: string) {
      retireExternalDocument(createBetterSqlite3Driver(peer.sqlite), { documentId: ID, deletedAt: at, hostName: peer.id });
    },
    live: (peer: RestorePeer) =>
      peer.sqlite.prepare('SELECT is_present FROM external_documents WHERE document_id = ?').pluck().get(ID) === 1
  }
};

function dropRow(peer: RestorePeer, kind: Kind) {
  peer.sqlite.prepare(kind === 'import_source' ? 'DELETE FROM import_sources WHERE source_fingerprint = ?'
    : 'DELETE FROM external_documents WHERE document_id = ?').run(ID);
}

describe.each(STARTERS)('records removed before a merge, rounds started by the %s', (starter) => {
  describe.each(['import_source', 'external_document'] as const)('%s', (kind) => {
    const { add, remove, live } = KINDS[kind];
    const both = async () => {
      await fixture.syncObjects(starter, kind);
      return [live(fixture.joiner), live(fixture.group)];
    };

    it('stays on both sides when the joining device had removed its copy', async () => {
      await add(fixture.group, before(1));
      await add(fixture.joiner, before(1));
      remove(fixture.joiner, before(2));
      fixture.merge();

      expect(await both()).toEqual([true, true]);
    });

    it('stays on both sides when the group had removed its copy', async () => {
      await add(fixture.joiner, before(1));
      await add(fixture.group, before(1));
      remove(fixture.group, before(2));
      fixture.merge();

      expect(await both()).toEqual([true, true]);
    });

    it('stays on both sides when the removing clock ran a few minutes ahead', async () => {
      await add(fixture.joiner, before(1));
      await add(fixture.group, before(1));
      fixture.merge();
      remove(fixture.group, new Date(Date.now() + 5 * 60_000).toISOString());

      expect(await both()).toEqual([true, true]);
    });

    it('stays removed when the joining device no longer holds the row', async () => {
      await add(fixture.joiner, before(1));
      await add(fixture.group, before(1));
      dropRow(fixture.joiner, kind);
      fixture.merge();
      remove(fixture.group, before(2));

      expect(await both()).toEqual([false, false]);
    });

    it('stays removed when it was removed after the merge', async () => {
      await add(fixture.joiner, before(1));
      await add(fixture.group, before(1));
      fixture.merge();
      remove(fixture.group, afterMerge());

      expect(await both()).toEqual([false, false]);
    });

    it('keeps the newer removal without a merge', async () => {
      await add(fixture.joiner, before(1));
      await add(fixture.group, before(1));
      remove(fixture.group, before(2));

      expect(await both()).toEqual([false, false]);
    });
  });
});
