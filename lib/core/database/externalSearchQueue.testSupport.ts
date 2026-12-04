import { textDevice } from '../../../electron/database/topicTextState.testSupport.js';

export const AT = '2026-10-07T00:00:00.000Z';

export type ExternalSearchHost = ReturnType<typeof textDevice>;

export function externalSearchHost() {
  const host = textDevice();
  host.sqlite.exec("ATTACH ':memory:' AS search");
  return host;
}

export function addExternal(host: ExternalSearchHost, id = 'document', body = 'Original body') {
  host.sqlite.prepare(`INSERT INTO external_documents (document_id, folder_id, relative_path, file_name,
    extension, source_size_bytes, source_modified_at, source_modified_ms, content_hash, title, content,
    indexed_at, created_at, updated_at) VALUES (?, 'folder', ?, 'Document.md', 'md', 1, ?, 1, ?, 'Original title', ?, ?, ?, ?)`)
    .run(id, `${id}.md`, AT, 'a'.repeat(64), body, AT, AT, AT);
}

export function addRemoved(host: ExternalSearchHost, sourcePath = 'source.md', body: string | null = 'Removed body') {
  host.sqlite.prepare(`INSERT INTO keep_import_items (rule_id, source_path, source_mtime_ms, source_size_bytes,
    local_node_state, last_status, first_seen_at, last_seen_at, deleted_at)
    VALUES ('rule', ?, 1, 1, 'locally_deleted', 'blocked_deleted', ?, ?, ?)`).run(sourcePath, AT, AT, AT);
  host.sqlite.prepare(`INSERT INTO keep_import_item_cache (rule_id, source_path, title, content,
    content_preview, source_mtime_ms, source_size_bytes, refreshed_at) VALUES ('rule', ?, 'Removed title',
    ?, 'Preview text', 1, 1, ?)`).run(sourcePath, body, AT);
}

export function addOpened(host: ExternalSearchHost, absolutePath: string) {
  host.sqlite.prepare(`INSERT INTO local_files (id, absolute_path, title, file_size, modified_at, last_opened_at,
    created_at, updated_at) VALUES (?, ?, 'Opened', 1, ?, ?, ?, ?)`).run(absolutePath, absolutePath, AT, AT, AT, AT);
}

export function queuedSources(host: ExternalSearchHost) {
  return host.sqlite.prepare(`SELECT id, invalidation_type AS type, target_id AS target, status, attempts, last_error
    FROM search_index_invalidations ORDER BY invalidation_type, target_id, id`).all() as Array<{
      attempts: number; id: number; last_error: string | null; status: string; target: string; type: string;
    }>;
}

export function indexedSources(host: ExternalSearchHost) {
  return host.sqlite.prepare(`SELECT m.kind, m.source_key AS key, s.title, s.content, s.heading, m.metadata
    FROM search.external_search_map m JOIN search.external_search s ON s.rowid = m.row_id
    ORDER BY m.kind, m.source_key`).all() as Array<{
      content: string; heading: string; key: string; kind: string; metadata: string | null; title: string;
    }>;
}
