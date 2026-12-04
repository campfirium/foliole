import type { DatabaseDriver, DatabaseRow } from './driver.js';
import { removedImportItemSql } from './externalSearchQueueSchema.js';
import type { FullTextSearchTokenizer } from './fullTextSearchIndexStrategy.js';
import type { DatabaseConnectionLike } from './migrationTypes.js';
import { STORED_SOURCE_INVALIDATION_TYPES, type StoredSourceInvalidationType } from './storedSourceSearchInvalidations.js';
import {
  createWorkspaceSearchMetadataTable, readWorkspaceSearchMetadata, writeWorkspaceSearchMetadata
} from './workspaceSearchSidecarMetadata.js';

export const EXTERNAL_SEARCH_INDEX_METADATA_KEY = 'external_schema';
const EXTERNAL_SEARCH_INDEX_VERSION = 2;

export type ExternalSearchEntryKind = 'external' | 'opened' | 'removed';

export interface ExternalSearchEntry {
  content: string;
  /** The stored article title, searched apart from the file name; empty where the title column already holds it. */
  heading: string;
  /** Display facts for sources the main library cannot answer for at query time. */
  metadata: string | null;
  path: string;
  title: string;
}

interface ExternalSearchIndexConnection extends DatabaseConnectionLike {
  driver: DatabaseDriver;
}

export function externalSearchEntryKind(type: StoredSourceInvalidationType): ExternalSearchEntryKind {
  if (type === 'stored_source_external') return 'external';
  return type === 'stored_source_removed' ? 'removed' : 'opened';
}

export function isExternalSearchIndexCurrent(connection: ExternalSearchIndexConnection, tokenizer: FullTextSearchTokenizer) {
  createWorkspaceSearchMetadataTable(connection.sqlite);
  const metadata = readWorkspaceSearchMetadata(connection.sqlite, EXTERNAL_SEARCH_INDEX_METADATA_KEY);
  return metadata?.version === EXTERNAL_SEARCH_INDEX_VERSION && metadata.tokenizer === tokenizer;
}

/** The next maintenance round refills the index from whatever the main library now holds. */
export function forgetExternalSearchIndex(sqlite: DatabaseConnectionLike['sqlite']) {
  createWorkspaceSearchMetadataTable(sqlite);
  sqlite.prepare('DELETE FROM search.search_metadata WHERE key = ?').run(EXTERNAL_SEARCH_INDEX_METADATA_KEY);
}

/** Empties only the external tables. Callers queue every source first, so an interrupted reset repeats. */
export function resetExternalSearchIndex(connection: ExternalSearchIndexConnection, tokenizer: FullTextSearchTokenizer) {
  connection.driver.transaction(() => {
    connection.sqlite.exec('DROP TABLE IF EXISTS search.external_search');
    connection.sqlite.exec('DROP TABLE IF EXISTS search.external_search_map');
    connection.sqlite.exec(`CREATE TABLE search.external_search_map (row_id INTEGER PRIMARY KEY,
      kind TEXT NOT NULL, source_key TEXT NOT NULL, metadata TEXT, UNIQUE(kind, source_key))`);
    connection.sqlite.exec(`CREATE VIRTUAL TABLE search.external_search USING fts5(
      title, path, content, heading, tokenize = '${tokenizer}')`);
    writeWorkspaceSearchMetadata(connection.sqlite, EXTERNAL_SEARCH_INDEX_METADATA_KEY,
      { version: EXTERNAL_SEARCH_INDEX_VERSION, tokenizer });
  });
}

const BACKFILL_SOURCES: Array<[StoredSourceInvalidationType, string]> = [
  ['stored_source_external', 'SELECT document_id AS key FROM external_documents WHERE is_present = 1'],
  ['stored_source_removed',
    `SELECT i.rule_id || ':' || i.source_path AS key FROM keep_import_items i WHERE ${removedImportItemSql('i')}`],
  ['stored_source_opened', 'SELECT absolute_path AS key FROM local_files WHERE missing_at IS NULL']
];

/** Main-library write: replaces whatever was still queued for these sources. */
export function enqueueExternalSearchBackfill(driver: DatabaseDriver, timestamp = new Date().toISOString()) {
  driver.transaction(() => {
    const types = STORED_SOURCE_INVALIDATION_TYPES.map(() => '?').join(', ');
    driver.execute(`DELETE FROM search_index_invalidations WHERE invalidation_type IN (${types})`,
      STORED_SOURCE_INVALIDATION_TYPES);
    for (const [type, sources] of BACKFILL_SOURCES) {
      driver.execute(`INSERT INTO search_index_invalidations
        (invalidation_type, target_id, status, attempts, created_at, updated_at)
        SELECT ?, source.key, 'pending', 0, ?, ? FROM (${sources}) source`, [type, timestamp, timestamp]);
    }
  });
}

export function toExternalFileStem(fileName: string) {
  return fileName.replace(/(?!^)\.[^.]*$/u, '').trim() || fileName;
}

interface StoredEntryRow extends DatabaseRow {
  content: string;
  file_name: string | null;
  heading: string;
  metadata: string | null;
  path: string;
  title: string;
}

const EXTERNAL_ENTRY_SQL = `SELECT '' AS title, d.title AS heading, d.file_name,
  d.file_name || ' ' || d.relative_path AS path, d.content, NULL AS metadata FROM external_documents d WHERE d.is_present = 1 AND d.document_id = ?`;
const REMOVED_ENTRY_SQL = `SELECT COALESCE(NULLIF(c.title, ''), i.source_path) AS title, '' AS heading,
  NULL AS file_name, i.source_path AS path,
  COALESCE(c.content, c.content_preview, '') AS content,
  json_object('ruleId', i.rule_id, 'sourcePath', i.source_path, 'deletedAt', COALESCE(i.deleted_at, i.first_seen_at),
    'firstSeenAt', i.first_seen_at, 'hasSourceUpdate', i.has_source_update,
    'lastImportedAt', i.last_imported_at, 'lastNodeId', i.last_node_id, 'contentPreview', c.content_preview) AS metadata
  FROM keep_import_items i LEFT JOIN keep_import_item_cache c
    ON c.rule_id = i.rule_id AND c.source_path = i.source_path
  WHERE ${removedImportItemSql('i')} AND i.rule_id || ':' || i.source_path = ?`;

/** Reads the one source article behind a queued key from the main library. */
export function readStoredExternalSearchEntry(
  driver: DatabaseDriver, kind: 'external' | 'removed', sourceKey: string
): ExternalSearchEntry | null {
  const row = driver.queryOne<StoredEntryRow>(kind === 'external' ? EXTERNAL_ENTRY_SQL : REMOVED_ENTRY_SQL, [sourceKey]);
  if (!row) return null;
  return { content: row.content, heading: row.heading, metadata: row.metadata, path: row.path,
    title: row.file_name === null ? row.title : toExternalFileStem(row.file_name) };
}

/** Writes only the search sidecar; the map row id addresses the FTS row without scanning it. */
export function writeExternalSearchEntry(
  driver: DatabaseDriver, kind: ExternalSearchEntryKind, sourceKey: string, entry: ExternalSearchEntry | null
) {
  driver.transaction(() => {
    const mapped = driver.queryOne<{ row_id: number }>(
      'SELECT row_id FROM search.external_search_map WHERE kind = ? AND source_key = ?', [kind, sourceKey]);
    if (mapped) driver.execute('DELETE FROM search.external_search WHERE rowid = ?', [mapped.row_id]);
    if (!entry) {
      if (mapped) driver.execute('DELETE FROM search.external_search_map WHERE row_id = ?', [mapped.row_id]);
      return;
    }
    let rowId: number | bigint | null = mapped?.row_id ?? null;
    if (rowId === null) {
      rowId = driver.execute('INSERT INTO search.external_search_map (kind, source_key, metadata) VALUES (?, ?, ?)',
        [kind, sourceKey, entry.metadata]).lastInsertRowId;
    } else {
      driver.execute('UPDATE search.external_search_map SET metadata = ? WHERE row_id = ?', [entry.metadata, rowId]);
    }
    driver.execute('INSERT INTO search.external_search (rowid, title, path, content, heading) VALUES (?, ?, ?, ?, ?)',
      [rowId, entry.title, entry.path, entry.content, entry.heading]);
  });
}
