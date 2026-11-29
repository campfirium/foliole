import type Database from 'better-sqlite3';

import { DESKTOP_FRESH_SCHEMA_STATEMENTS } from '../../lib/core/database/desktopFreshSchemaStatements.js';
import { bindParentOrderWriter } from '../../lib/core/database/parentOrderWriter.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { migrateStoredDataImages } from './storedDataImageMigration.js';

/** Stands for the writer of the private copy; nothing written there under this name reaches a library. */
export const MERGE_SOURCE_WRITER = 'library-merge';

// A phone library lacks these; the shared body and version writes record into them.
const DESKTOP_WRITE_TABLES = /CREATE TABLE (?:IF NOT EXISTS )?(?:settings|node_sync_state_backfill|search_index_invalidations)\b/i;

/**
 * Converts inline images in the private copy of a library being merged, so the merge compares and brings in
 * the same bodies an upgraded library holds. Free of Electron imports for the upgrade worker.
 */
export function convertMergeSourceImages(sqlite: Database.Database,
  input: { assetsDir: string; dbPath: string; onProgress?: (done: number, total: number) => void }) {
  const driver = createBetterSqlite3Driver(sqlite);
  driver.transaction(() => {
    for (const statement of DESKTOP_FRESH_SCHEMA_STATEMENTS) {
      if (DESKTOP_WRITE_TABLES.test(statement)) sqlite.exec(statement);
    }
    // Moving split parts back asks for a host name, which a phone keeps elsewhere.
    driver.execute("INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('host_name', ?, ?)",
      [JSON.stringify(MERGE_SOURCE_WRITER), new Date().toISOString()]);
    sqlite.exec('CREATE TEMP TABLE merge_source_versions AS SELECT id, current_version_id FROM nodes');
    bindParentOrderWriter(driver, { deviceAnchor: MERGE_SOURCE_WRITER, libraryPath: input.dbPath });
    migrateStoredDataImages({ driver, sqlite }, { assetsDir: input.assetsDir, hostName: MERGE_SOURCE_WRITER,
      ...(input.onProgress ? { onProgress: input.onProgress } : {}) });
    // The merge recognizes a source version this library already holds; converting must not make it look new.
    sqlite.exec(`UPDATE nodes SET current_version_id = before.current_version_id
      FROM temp.merge_source_versions AS before
      WHERE nodes.id = before.id AND nodes.current_version_id IS NOT before.current_version_id;
      DROP TABLE temp.merge_source_versions`);
  });
}
