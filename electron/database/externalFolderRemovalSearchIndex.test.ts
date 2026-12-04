// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { retireExternalFolder } from '../../lib/core/database/externalFolderRetirement.js';

import { closeLibraries, createPeer, startLibraries, type Peer } from './syncLibrary.testSupport.js';

let peer: Peer;
vi.mock('./connection.js', () => ({ openDatabaseConnection: () => ({ driver: peer.driver, sqlite: peer.db }) }));
beforeEach(async () => { await startLibraries(); peer = createPeer('owner'); });
afterEach(closeLibraries);

const queued = () => peer.db.prepare(`SELECT target_id FROM search_index_invalidations
  WHERE invalidation_type = 'stored_source_external' ORDER BY target_id`).pluck().all();
const clearQueue = () => peer.db.exec('DELETE FROM search_index_invalidations');

function addDocument(folderId: string, name: string) {
  peer.db.prepare(`INSERT INTO external_documents (document_id, folder_id, relative_path, file_name, extension,
    source_size_bytes, source_modified_at, source_modified_ms, content_hash, title, opening_text, content,
    reference_kind, reference_json, indexed_at, is_present, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'md', 1, 'now', 1, 'hash', ?, '', 'body', 'path', '{}', 'now', 1, 'now', 'now')`)
    .run(`${folderId}:${name}`, folderId, name, name, name);
}

const remove = (folderId: string) => peer.driver.transaction((driver) =>
  retireExternalFolder(driver, folderId, '2026-07-24T00:00:00.000Z', 'owner'));

it('queues only the removed folder for search removal and keeps maintaining the index', () => {
  addDocument('gone', 'a.md');
  addDocument('gone', 'b.md');
  addDocument('kept', 'c.md');
  clearQueue();

  remove('gone');

  expect(queued()).toEqual(['gone:a.md', 'gone:b.md']);
  clearQueue();
  peer.db.prepare("DELETE FROM external_documents WHERE document_id = 'kept:c.md'").run();
  expect(queued()).toEqual(['kept:c.md']);
});

it('leaves documents, the search queue and index maintenance intact when removal fails', () => {
  addDocument('gone', 'a.md');
  clearQueue();
  peer.db.exec(`CREATE TRIGGER reject_removal BEFORE DELETE ON external_documents
    BEGIN SELECT RAISE(ABORT, 'removal_rejected'); END`);

  expect(() => remove('gone')).toThrow('removal_rejected');

  expect(queued()).toEqual([]);
  expect(peer.db.prepare('SELECT document_id FROM external_documents').pluck().all()).toEqual(['gone:a.md']);
  peer.db.exec('DROP TRIGGER reject_removal');
  peer.db.prepare('DELETE FROM external_documents').run();
  expect(queued()).toEqual(['gone:a.md']);
});
