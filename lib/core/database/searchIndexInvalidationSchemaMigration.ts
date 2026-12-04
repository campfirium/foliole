import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { SEARCH_INDEX_INVALIDATION_SCHEMA_STATEMENTS } from './searchIndexInvalidationSchemaStatements.js';

function tableExists(sqlite: DatabaseMigrationTarget, tableName: string) {
  const row = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .all(tableName)[0] as { name?: string } | undefined;
  return row?.name === tableName;
}

function readQueueSequence(sqlite: DatabaseMigrationTarget) {
  const row = sqlite.prepare("SELECT seq FROM sqlite_sequence WHERE name = 'search_index_invalidations'")
    .all()[0] as { seq?: number } | undefined;
  return row?.seq ?? null;
}

/** Row ids are source generations, so the rebuilt queue must not hand an old one out again. */
function restoreQueueSequence(sqlite: DatabaseMigrationTarget, sequence: number) {
  const value = Math.trunc(sequence);
  sqlite.exec(`INSERT INTO sqlite_sequence (name, seq) SELECT 'search_index_invalidations', ${value}
    WHERE NOT EXISTS (SELECT 1 FROM sqlite_sequence WHERE name = 'search_index_invalidations')`);
  sqlite.exec(`UPDATE sqlite_sequence SET seq = MAX(seq, ${value}) WHERE name = 'search_index_invalidations'`);
}

/** Renaming the old table would carry triggers that feed the queue along with it. */
function detachQueueTriggers(sqlite: DatabaseMigrationTarget) {
  const triggers = sqlite.prepare(`SELECT name, sql FROM sqlite_master
    WHERE type = 'trigger' AND sql LIKE '%search_index_invalidations%'`).all() as Array<{ name: string; sql: string }>;
  for (const trigger of triggers) sqlite.exec(`DROP TRIGGER ${trigger.name}`);
  return triggers;
}

export function migrateSearchIndexInvalidationTypes(sqlite: DatabaseMigrationTarget) {
  if (!tableExists(sqlite, 'search_index_invalidations')) {
    SEARCH_INDEX_INVALIDATION_SCHEMA_STATEMENTS.forEach((statement) => sqlite.exec(statement));
    return;
  }
  const sequence = readQueueSequence(sqlite);
  const triggers = detachQueueTriggers(sqlite);
  sqlite.exec('DROP INDEX IF EXISTS idx_search_index_invalidations_pending');
  sqlite.exec('DROP INDEX IF EXISTS idx_search_index_invalidations_claim');
  sqlite.exec('DROP INDEX IF EXISTS idx_search_index_invalidations_type_claim');
  sqlite.exec('ALTER TABLE search_index_invalidations RENAME TO search_index_invalidations_v40');
  SEARCH_INDEX_INVALIDATION_SCHEMA_STATEMENTS.forEach((statement) => sqlite.exec(statement));
  sqlite.exec(`INSERT INTO search_index_invalidations (
      id, invalidation_type, target_id, status, attempts, last_error, created_at, updated_at, claimed_at, completed_at
    )
    SELECT id, invalidation_type, target_id, status, attempts, last_error, created_at, updated_at, claimed_at, completed_at
    FROM search_index_invalidations_v40`);
  sqlite.exec('DROP TABLE search_index_invalidations_v40');
  if (sequence !== null) restoreQueueSequence(sqlite, sequence);
  for (const trigger of triggers) sqlite.exec(trigger.sql);
}
