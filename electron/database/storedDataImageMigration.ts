import { BODY_PART_ID_PREFIX, bodyPartPrefix } from '../../lib/core/database/bodyPartitionIdentity.js';
import type { DatabaseDriver } from '../../lib/core/database/driver.js';

import type { DatabaseConnection } from './connection.js';
import { migrateStoredDataImageNode, type StoredDataImageMigrationInput } from './storedDataImageNodeMigration.js';

// Split families are rejoined and converted as one body, not part by part.
function isSplitParent(driver: DatabaseDriver, nodeId: string) {
  const prefix = bodyPartPrefix(nodeId);
  return Boolean(driver.queryOne('SELECT 1 AS found FROM nodes WHERE id >= ? AND id < ? LIMIT 1',
    [prefix, `${prefix}￿`]));
}

function readCandidateIds(driver: DatabaseDriver) {
  return driver.queryAll<{ id: string }>(
    `SELECT id FROM nodes
     WHERE (content LIKE '%data:%' OR content LIKE '%data\\%3a%' ESCAPE '\\')
       AND substr(id, 1, ?) <> ?
     ORDER BY id`, [BODY_PART_ID_PREFIX.length, BODY_PART_ID_PREFIX]).map(row => row.id)
    .filter(id => !isSplitParent(driver, id));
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
  for (const nodeId of readCandidateIds(driver)) {
    try {
      if (driver.transaction(() => migrateStoredDataImageNode(driver, nodeId, input))) result.converted += 1;
    } catch (error) {
      if (!sqlite.inTransaction || isEnvironmentError(error)) throw error;
      result.failed.push(nodeId);
      console.error('[database] stored inline images kept after a conversion error', { nodeId, error });
    }
  }
  return result;
}
