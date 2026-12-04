// @vitest-environment node
import { expect, it } from 'vitest';

import { addExternal, addOpened, addRemoved, AT, externalSearchHost, queuedSources } from './externalSearchQueue.testSupport.js';
import type { ExternalSearchHost } from './externalSearchQueue.testSupport.js';
import { migrateExternalSearchQueue } from './externalSearchQueueSchema.js';

const OLD_QUEUE = `CREATE TABLE search_index_invalidations (
  id INTEGER PRIMARY KEY AUTOINCREMENT, invalidation_type TEXT NOT NULL, target_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, claimed_at TEXT, completed_at TEXT,
  CHECK (invalidation_type IN ('node_workspace', 'node_pdf', 'attachment_pdf', 'node_subtree_path',
    'node_subtree_deleted', 'node_subtree_restored')),
  CHECK (status IN ('pending', 'running', 'failed', 'completed')))`;

const queueObjects = (host: ExternalSearchHost) => host.sqlite.prepare(`SELECT type, name, sql FROM sqlite_master
  WHERE name LIKE 'search_queue_%' OR name LIKE 'idx_search_index_invalidations%'
    OR name = 'idx_keep_import_items_search_key' ORDER BY name`).all();

function downgrade(host: ExternalSearchHost) {
  const triggers = host.sqlite.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'search_queue_%'")
    .pluck().all() as string[];
  for (const name of triggers) host.sqlite.exec(`DROP TRIGGER ${name}`);
  host.sqlite.exec(`DROP INDEX idx_keep_import_items_search_key; DROP TABLE search_index_invalidations; ${OLD_QUEUE}`);
}

const clearQueue = (host: ExternalSearchHost) => host.sqlite.exec('DELETE FROM search_index_invalidations');
const targets = (host: ExternalSearchHost) => queuedSources(host).map((row) => `${row.type}:${row.target}`);

it('upgrades the queue in place, keeping its rows and never reissuing a retired row id', () => {
  const host = externalSearchHost();
  try {
    const fresh = queueObjects(host);
    downgrade(host);
    const insert = host.sqlite.prepare(`INSERT INTO search_index_invalidations
      (id, invalidation_type, target_id, attempts, last_error, created_at, updated_at) VALUES (?, 'node_pdf', ?, 3, 'Kept', ?, ?)`);
    insert.run(5, 'kept', AT, AT);
    insert.run(100, 'retired', AT, AT);
    host.sqlite.exec('DELETE FROM search_index_invalidations WHERE id = 100');
    const before = queuedSources(host);
    migrateExternalSearchQueue(host.sqlite);
    expect(queuedSources(host)).toEqual(before);
    expect(queueObjects(host)).toEqual(fresh);
    addExternal(host);
    expect(queuedSources(host).find((row) => row.target === 'document')?.id).toBe(101);
    expect(host.sqlite.prepare("SELECT count(*) FROM stored_source_search WHERE source_key = 'document'").pluck().get()).toBe(1);
  } finally { host.sqlite.close(); }
});

it('queues external documents only when searchable facts change, including both sides of a key change', () => {
  const host = externalSearchHost();
  try {
    addExternal(host);
    expect(targets(host)).toEqual(['stored_source_external:document']);
    clearQueue(host);
    host.sqlite.exec("UPDATE external_documents SET updated_at = 'later', content = content, title = title");
    expect(targets(host)).toEqual([]);
    host.sqlite.exec("UPDATE external_documents SET content = 'Changed body'");
    host.sqlite.exec("UPDATE external_documents SET title = 'Changed title'");
    expect(targets(host)).toEqual(['stored_source_external:document']);
    clearQueue(host);
    host.sqlite.exec("UPDATE external_documents SET document_id = 'renamed'");
    expect(targets(host)).toEqual(['stored_source_external:document', 'stored_source_external:renamed']);
    clearQueue(host);
    host.sqlite.exec('UPDATE external_documents SET is_present = 0');
    expect(targets(host)).toEqual(['stored_source_external:renamed']);
    clearQueue(host);
    host.sqlite.exec('DELETE FROM external_documents');
    expect(targets(host)).toEqual([]);
  } finally { host.sqlite.close(); }
});

it('queues removed sources only while an import item is dismissed', () => {
  const host = externalSearchHost();
  try {
    host.sqlite.prepare(`INSERT INTO keep_import_items (rule_id, source_path, source_mtime_ms, source_size_bytes,
      local_node_state, last_status, first_seen_at, last_seen_at) VALUES ('rule', 'kept.md', 1, 1, 'linked', 'imported', ?, ?)`)
      .run(AT, AT);
    host.sqlite.exec("UPDATE keep_import_items SET last_imported_at = 'later'");
    expect(targets(host)).toEqual([]);
    addRemoved(host);
    expect(targets(host)).toEqual(['stored_source_removed:rule:source.md']);
    clearQueue(host);
    host.sqlite.exec("UPDATE keep_import_items SET last_seen_at = 'later'");
    expect(targets(host)).toEqual([]);
    host.sqlite.exec("UPDATE keep_import_item_cache SET content = 'New body'");
    expect(targets(host)).toEqual(['stored_source_removed:rule:source.md']);
    clearQueue(host);
    host.sqlite.exec("UPDATE keep_import_items SET local_node_state = 'linked' WHERE source_path = 'source.md'");
    expect(targets(host)).toEqual(['stored_source_removed:rule:source.md']);
  } finally { host.sqlite.close(); }
});

it('queues opened files on open and save but not on cursor moves', () => {
  const host = externalSearchHost();
  try {
    addOpened(host, '/files/note.md');
    expect(targets(host)).toEqual(['stored_source_opened:/files/note.md']);
    clearQueue(host);
    host.sqlite.exec("UPDATE local_files SET cursor_from = 4, updated_at = 'later'");
    expect(targets(host)).toEqual([]);
    host.sqlite.exec("UPDATE local_files SET modified_at = 'later'");
    expect(targets(host)).toEqual(['stored_source_opened:/files/note.md']);
  } finally { host.sqlite.close(); }
});

it('rolls the source write back with its queue entry', () => {
  const host = externalSearchHost();
  try {
    addExternal(host);
    const queued = queuedSources(host);
    host.sqlite.exec(`CREATE TRIGGER reject_queue BEFORE INSERT ON search_index_invalidations
      BEGIN SELECT RAISE(ABORT, 'reject_enqueue'); END`);
    expect(() => host.sqlite.exec("UPDATE external_documents SET title = 'Changed'")).toThrow('reject_enqueue');
    expect(queuedSources(host)).toEqual(queued);
    expect(host.sqlite.prepare('SELECT title FROM external_documents').pluck().get()).toBe('Original title');
  } finally { host.sqlite.close(); }
});
