import type { DatabaseMigrationTarget } from './migrationTypes.js';

const SOURCE_TABLES = ['external_documents', 'keep_import_items', 'keep_import_item_cache'] as const;

/** Search entries for stored sources live in the sidecar now; the main-library copy and its triggers go. */
export function migrateStoredSourceSearchRetirement(sqlite: DatabaseMigrationTarget) {
  for (const table of SOURCE_TABLES) {
    for (const event of ['insert', 'update', 'delete']) sqlite.exec(`DROP TRIGGER IF EXISTS stored_search_${table}_${event}`);
  }
  sqlite.exec('DROP TABLE IF EXISTS stored_source_search');
}
