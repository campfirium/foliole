import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { tableExists } from './numberedMigrationHelpers.js';

/** Desktop lookups of import records by the node or source that produced them. */
const INDEXES = [
  { table: 'import_runs', sql: 'CREATE INDEX IF NOT EXISTS idx_import_runs_node ON import_runs (node_id, imported_at)' },
  { table: 'import_runs', sql: `CREATE INDEX IF NOT EXISTS idx_import_runs_source_content
    ON import_runs (source_fingerprint, content_fingerprint)` },
  { table: 'import_sources', sql: `CREATE INDEX IF NOT EXISTS idx_import_sources_latest_node
    ON import_sources (latest_node_id)` },
  // The node delete and trash triggers address locators by node.
  { table: 'stored_import_locators', sql: `CREATE INDEX IF NOT EXISTS idx_stored_import_node
    ON stored_import_locators (node_id)` }
] as const;

export const IMPORT_LOOKUP_INDEX_SCHEMA = INDEXES.map((index) => index.sql);

export function migrateImportLookupIndexes(sqlite: DatabaseMigrationTarget) {
  for (const index of INDEXES) {
    if (tableExists(sqlite, index.table)) sqlite.exec(index.sql);
  }
}
