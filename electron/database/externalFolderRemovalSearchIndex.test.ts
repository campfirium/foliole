// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { retireExternalFolder } from '../../lib/core/database/externalFolderRetirement.js';

import { closeLibraries, createPeer, startLibraries, type Peer } from './syncLibrary.testSupport.js';

let peer: Peer;
vi.mock('./connection.js', () => ({ openDatabaseConnection: () => ({ driver: peer.driver, sqlite: peer.db }) }));
beforeEach(async () => { await startLibraries(); peer = createPeer('owner'); });
afterEach(closeLibraries);

const indexed = () => peer.db.prepare(
  "SELECT source_key FROM stored_source_search WHERE kind = 'external' ORDER BY source_key").pluck().all();

function addDocument(folderId: string, name: string) {
  peer.db.prepare(`INSERT INTO external_documents (document_id, folder_id, relative_path, file_name, extension,
    source_size_bytes, source_modified_at, source_modified_ms, content_hash, title, opening_text, content,
    reference_kind, reference_json, indexed_at, is_present, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'md', 1, 'now', 1, 'hash', ?, '', 'body', 'path', '{}', 'now', 1, 'now', 'now')`)
    .run(`${folderId}:${name}`, folderId, name, name, name);
}

const remove = (folderId: string) => peer.driver.transaction((driver) =>
  retireExternalFolder(driver, folderId, '2026-07-24T00:00:00.000Z', 'owner'));

it('drops only the removed folder from search and keeps maintaining the index', () => {
  addDocument('gone', 'a.md');
  addDocument('gone', 'b.md');
  addDocument('kept', 'c.md');

  remove('gone');

  expect(indexed()).toEqual(['kept:c.md']);
  peer.db.prepare("DELETE FROM external_documents WHERE document_id = 'kept:c.md'").run();
  expect(indexed()).toEqual([]);
});

it('leaves documents, search entries and index maintenance intact when removal fails', () => {
  addDocument('gone', 'a.md');
  peer.db.exec(`CREATE TRIGGER reject_removal BEFORE DELETE ON external_documents
    BEGIN SELECT RAISE(ABORT, 'removal_rejected'); END`);

  expect(() => remove('gone')).toThrow('removal_rejected');

  expect(indexed()).toEqual(['gone:a.md']);
  peer.db.exec('DROP TRIGGER reject_removal');
  peer.db.prepare('DELETE FROM external_documents').run();
  expect(indexed()).toEqual([]);
});
