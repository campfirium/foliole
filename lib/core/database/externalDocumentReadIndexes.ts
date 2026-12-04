import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { tableExists } from './numberedMigrationHelpers.js';

export const EXTERNAL_DOCUMENT_PATH_INDEX = 'idx_external_documents_present_path';
export const EXTERNAL_DOCUMENT_RESOLVE_INDEX = 'idx_external_documents_resolve';

// These columns are stored after the article body. Without them in an index, merely testing whether a
// document is present reads its whole body.
export const EXTERNAL_DOCUMENT_READ_INDEX_STATEMENTS = [
  `CREATE INDEX IF NOT EXISTS ${EXTERNAL_DOCUMENT_PATH_INDEX}
    ON external_documents (folder_id, relative_path, reference_kind, reference_json) WHERE is_present = 1`,
  `CREATE INDEX IF NOT EXISTS ${EXTERNAL_DOCUMENT_RESOLVE_INDEX}
    ON external_documents (document_id, is_present, folder_id, reference_kind, reference_json, updated_at)`
];

export function migrateExternalDocumentReadIndexes(sqlite: DatabaseMigrationTarget) {
  if (!tableExists(sqlite, 'external_documents')) return;
  for (const statement of EXTERNAL_DOCUMENT_READ_INDEX_STATEMENTS) sqlite.exec(statement);
}
