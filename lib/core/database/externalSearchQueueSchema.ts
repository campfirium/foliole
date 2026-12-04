import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { tableExists } from './numberedMigrationHelpers.js';
import { migrateSearchIndexInvalidationTypes } from './searchIndexInvalidationSchemaMigration.js';
import { storedSourceEnqueueTriggerSql, type StoredSourceInvalidationType } from './storedSourceSearchInvalidations.js';

/** A source the user dismissed while it is still on disk; `row` is a trigger alias or table alias. */
export function removedImportItemSql(row: string) {
  return `${row}.source_state = 'present' AND ${row}.local_node_state = 'locally_deleted'
    AND ${row}.last_status = 'blocked_deleted'`;
}

interface QueuedSource {
  columns: string[];
  /** Whether a row in this state has an index entry; absent means every row does. */
  indexed?: (row: 'old' | 'new') => string;
  key: (row: 'old' | 'new') => string;
  table: string;
  type: StoredSourceInvalidationType;
}

const importKey = (row: string) => `${row}.rule_id || ':' || ${row}.source_path`;

const cacheOfRemovedItem = (row: 'old' | 'new') => `EXISTS (SELECT 1 FROM keep_import_items i
  WHERE i.rule_id = ${row}.rule_id AND i.source_path = ${row}.source_path AND ${removedImportItemSql('i')})`;

const QUEUED_SOURCES: QueuedSource[] = [
  { table: 'external_documents', type: 'stored_source_external', key: (row) => `${row}.document_id`,
    indexed: (row) => `${row}.is_present = 1`,
    columns: ['document_id', 'title', 'content', 'file_name', 'relative_path', 'is_present'] },
  { table: 'keep_import_items', type: 'stored_source_removed', key: importKey, indexed: removedImportItemSql,
    columns: ['rule_id', 'source_path', 'source_state', 'local_node_state', 'last_status', 'deleted_at',
      'first_seen_at', 'has_source_update', 'last_imported_at', 'last_node_id'] },
  { table: 'keep_import_item_cache', type: 'stored_source_removed', key: importKey, indexed: cacheOfRemovedItem,
    columns: ['rule_id', 'source_path', 'title', 'content', 'content_preview'] },
  { table: 'local_files', type: 'stored_source_opened', key: (row) => `${row}.absolute_path`,
    columns: ['absolute_path', 'file_size', 'modified_at', 'missing_at', 'last_opened_at'] }
];

function enqueueTrigger(source: QueuedSource, name: string, event: string, row: 'old' | 'new', when: string) {
  return `CREATE TRIGGER IF NOT EXISTS search_queue_${source.table}_${name} AFTER ${event} ON ${source.table}
    ${when ? `WHEN ${when}` : ''} BEGIN ${storedSourceEnqueueTriggerSql(source.type, source.key(row))} END`;
}

function sourceTriggers(source: QueuedSource) {
  const changed = source.columns.map((column) => `old.${column} IS NOT new.${column}`).join(' OR ');
  const relevant = source.indexed ? `(${source.indexed('old')} OR ${source.indexed('new')}) AND ` : '';
  return [
    enqueueTrigger(source, 'insert', 'INSERT', 'new', source.indexed?.('new') ?? ''),
    enqueueTrigger(source, 'update', 'UPDATE', 'new', `${relevant}(${changed})`),
    enqueueTrigger(source, 'rekey', 'UPDATE', 'old', `${relevant}${source.key('old')} IS NOT ${source.key('new')}`),
    enqueueTrigger(source, 'delete', 'DELETE', 'old', source.indexed?.('old') ?? '')
  ];
}

const REMOVED_KEY_INDEX = `CREATE INDEX IF NOT EXISTS idx_keep_import_items_search_key
  ON keep_import_items (rule_id || ':' || source_path)`;

export const EXTERNAL_SEARCH_QUEUE_SCHEMA = [REMOVED_KEY_INDEX, ...QUEUED_SOURCES.flatMap(sourceTriggers)];

export function migrateExternalSearchQueue(sqlite: DatabaseMigrationTarget) {
  migrateSearchIndexInvalidationTypes(sqlite);
  const missing = QUEUED_SOURCES.some((source) => !tableExists(sqlite, source.table));
  if (missing) return;
  for (const statement of EXTERNAL_SEARCH_QUEUE_SCHEMA) sqlite.exec(statement);
}
