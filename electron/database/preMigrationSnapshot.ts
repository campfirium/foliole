import { readUserVersion } from '../../lib/core/database/databaseUserVersion.js';
import { DATABASE_SCHEMA_VERSION } from '../../lib/core/database/migrations.js';
import { NUMBERED_MIGRATION_BASE_VERSION } from '../../lib/core/database/numberedMigrations.js';

import type { DatabaseConnection } from './connection.js';
import { needsLegacyBodyConsistencySnapshot } from './legacyBodyConsistencyMigration.js';
import { needsBodyReclamationSnapshot } from './legacyBodyMigrationState.js';
import {
  createManagedSafetySnapshotForMigration,
  discardManagedMigrationSnapshot,
  settleManagedMigrationSnapshot
} from './managedSafetySnapshots.js';
import { needsOrphanedReadingStateSnapshot } from './orphanedReadingStateMigration.js';
import { resolveRuntimeDataPaths } from './runtimeDataPaths.js';
import { assertStoredDataImageUpgradeSpace } from './storedDataImageUpgradeSpace.js';

function createPreMigrationSnapshotIfNeeded(connection: DatabaseConnection) {
  const currentVersion = readUserVersion(connection.sqlite);
  const retryRepair = currentVersion === DATABASE_SCHEMA_VERSION &&
    (needsLegacyBodyConsistencySnapshot(connection) || needsOrphanedReadingStateSnapshot(connection) ||
      needsBodyReclamationSnapshot(connection.sqlite));
  if (currentVersion < NUMBERED_MIGRATION_BASE_VERSION || (currentVersion >= DATABASE_SCHEMA_VERSION && !retryRepair)) {
    return null;
  }
  const { dbPath, sqlite } = connection;
  assertStoredDataImageUpgradeSpace(sqlite, { assetsDir: resolveRuntimeDataPaths().assetsDir, dbPath, version: currentVersion });
  return createManagedSafetySnapshotForMigration({
    reason: 'pre-migration',
    sourceDatabase: connection.sqlite,
    sourcePath: connection.dbPath
  });
}

/**
 * Runs an upgrade behind a full snapshot. The upgrade is one transaction, so until it reports its commit a
 * failure leaves the library as it was and the snapshot is dropped; otherwise every retry would leave one more copy.
 */
export function runWithPreMigrationSnapshot<T>(connection: DatabaseConnection, upgrade: (onCommitted: () => void) => T): T {
  const pending = createPreMigrationSnapshotIfNeeded(connection);
  let committed = false;
  try {
    const result = upgrade(() => { committed = true; });
    if (pending) settleManagedMigrationSnapshot(pending.snapshot, pending.protection);
    return result;
  } catch (error) {
    if (committed) pending?.protection.release();
    else if (pending) discardManagedMigrationSnapshot(pending.snapshot, pending.protection);
    throw error;
  }
}
