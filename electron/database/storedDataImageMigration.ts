import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { listStoredBodyFamilyRootIds } from '../../lib/core/database/storedBodyFamily.js';

import type { DatabaseConnection } from './connection.js';
import { migrateStoredDataImageFamily, readStoredDataImageFamilyIds } from './storedDataImageFamilyMigration.js';
import { migrateStoredDataImageNode, type StoredDataImageMigrationInput } from './storedDataImageNodeMigration.js';

function readCandidateIds(driver: DatabaseDriver) {
  return driver.queryAll<{ id: string }>(
    `SELECT id FROM nodes
     WHERE content LIKE '%data:%' OR content LIKE '%data\\%3a%' ESCAPE '\\'
     ORDER BY id`).map(row => row.id);
}

// SQLite and file system errors carry a code; they mean the upgrade cannot go on safely.
function isEnvironmentError(error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && !code.startsWith('SQLITE_CONSTRAINT');
}

/** Runs inside the schema transaction. A material that cannot be converted keeps its stored text. */
export function migrateStoredDataImages(connection: Pick<DatabaseConnection, 'driver' | 'sqlite'>,
  input: StoredDataImageMigrationInput) {
  const { driver, sqlite } = connection;
  const result = { converted: 0, failed: [] as string[] };
  const kept = new Set<string>();
  // Split materials first: rejoining empties the parts they retire.
  const rootIds = listStoredBodyFamilyRootIds(driver);
  const total = rootIds.length + readCandidateIds(driver).length;
  let done = 0;
  const advance = () => { if (total) input.onProgress?.(Math.min(done, total), total); };
  const attempt = (nodeId: string, migrate: typeof migrateStoredDataImageFamily) => {
    try {
      if (driver.transaction(() => migrate(driver, nodeId, input))) result.converted += 1;
      return true;
    } catch (error) {
      if (!sqlite.inTransaction || isEnvironmentError(error)) throw error;
      result.failed.push(nodeId);
      console.error('[database] stored inline images kept after a conversion error', { nodeId, error });
      return false;
    } finally {
      done += 1;
      advance();
    }
  };
  advance();
  for (const rootId of rootIds) {
    if (!attempt(rootId, migrateStoredDataImageFamily)) {
      for (const id of readStoredDataImageFamilyIds(driver, rootId)) kept.add(id);
    }
  }
  for (const nodeId of readCandidateIds(driver)) {
    if (!kept.has(nodeId)) attempt(nodeId, migrateStoredDataImageNode);
  }
  done = total;
  advance();
  return result;
}
