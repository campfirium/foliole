import { createHash } from 'node:crypto';

import { readUserVersion } from '../../lib/core/database/databaseUserVersion.js';
import {
  initializeDatabaseConnection,
  isLegacyDatabaseRebuildRequiredError
} from '../../lib/core/database/migrations.js';
import { bindParentOrderWriter } from '../../lib/core/database/parentOrderWriter.js';
import { initializeWorkspaceSearchSidecar } from '../../lib/core/database/workspaceSearchSidecar.js';
import { reconcileFeedSyncState } from '../../lib/core/feed/feedSyncReconcile.js';
import { publishAttachmentLibraryPathSnapshot } from '../attachments/attachmentLibraryPathSnapshot.js';
import { loadDesktopLibraryWriterBinding } from '../deviceAnchorStore.js';
import { resolveDesktopHostName } from '../sync/companionLanPayloads.js';

import {
  closeDatabaseConnection,
  enableDatabaseWriteAheadLog,
  openDatabaseConnection,
  notifyDatabaseConnectionReady,
  resolveDatabasePath
} from './connection.js';
import { isDatabaseFileDamaged, setAsideDamagedSidecars } from './databaseFileDamage.js';
import type { DatabaseFileNameMigrationResult } from './databaseFileNameMigration.js';
import { runDesktopLibraryDataUpgrade } from './desktopLibraryUpgradeHooks.js';
import { clearRetiredEditorOperationHistory } from './editorOperationHistory.js';
import { migrateDesktopHostProfile } from './hostProfile.js';
import {
  isDatabaseCorruptionError,
  moveDatabaseToPreRebuildSnapshot,
  recoverCorruptedDatabase,
  verifyDatabaseIntegrity
} from './integrity.js';
import { captureLegacyAttachmentTargets } from './legacyAttachmentReferenceMigration.js';
import { runWithPreMigrationSnapshot } from './preMigrationSnapshot.js';
import { migrateLegacyReadwiseDeviceConnection } from './readwiseDeviceConnection.js';
import { ensureReadwiseSourceModeInitialized } from './readwiseSourceMode.js';
import { cleanAbandonedRequestSyncFiles } from './requestSyncTemporaryCleanup.js';
import { removeRetiredExternalSearchCache } from './retiredExternalSearchCache.js';
import { resolveRuntimeDataPaths } from './runtimeDataPaths.js';
import { rebindStartupMemberIdentity } from './startupMemberIdentity.js';
import { loadUnfinishedBackupRestore } from './unfinishedBackupRestore.js';
import { seedInitialWorkspace } from './workspaceBootstrap.js';

export { DATABASE_SCHEMA_VERSION, initializeDatabaseSchema } from '../../lib/core/database/migrations.js';

type DatabaseInitStageReporter = (stage: string, payload?: unknown) => void;

function shouldSkipStartupWalEnable() {
  return process.env.FOLIOLE_SKIP_STARTUP_WAL_ENABLE === '1';
}

function shouldSkipStartupSchemaInit() {
  return process.env.FOLIOLE_SKIP_STARTUP_SCHEMA_INIT === '1';
}

function reportDatabaseFileNameMigration(
  reportStage: DatabaseInitStageReporter | undefined,
  result: DatabaseFileNameMigrationResult
) {
  reportStage?.(`database_filename_migration_${result.status}`, {
    legacyPath: result.legacyPath,
    nextPath: result.nextPath
  });
}

function enableStartupWriteAheadLog(connection: ReturnType<typeof openDatabaseConnection>, reportStage?: DatabaseInitStageReporter) {
  if (shouldSkipStartupWalEnable()) {
    reportStage?.('database_wal_enable_skipped', {
      reason: 'startup-wal-enable-disabled'
    });
    return;
  }
  enableDatabaseWriteAheadLog(connection);
}

function initializeOpenedDatabase(connection: ReturnType<typeof openDatabaseConnection>, reportStage?: DatabaseInitStageReporter, deferSearchIndex = false, requireSchema = false, rebindMemberIdentity = false) {
  reportStage?.('database_integrity_check_skipped', {
    reason: 'routine-startup-check-disabled'
  });
  enableStartupWriteAheadLog(connection, reportStage);
  if (!requireSchema && shouldSkipStartupSchemaInit()) {
    reportStage?.('database_schema_init_skipped', {
      reason: 'startup-schema-init-disabled'
    });
    return connection;
  }
  reportStage?.('database_schema_init_start');
  const initializedConnection = runWithPreMigrationSnapshot(connection, (onCommitted) =>
    initializeSchemaWorkspaceAndSearch(connection, resolveDesktopHostName(), deferSearchIndex, rebindMemberIdentity, onCommitted));
  clearRetiredEditorOperationHistory();
  removeRetiredExternalSearchCache(connection.dbPath);
  reportStage?.('database_schema_init_complete');
  return initializedConnection;
}

function initializeSchemaWorkspaceAndSearch(
  connection: ReturnType<typeof openDatabaseConnection>,
  currentHostName: string,
  deferSearchIndex = false,
  rebindMemberIdentity = false,
  onCommitted: () => void = () => undefined
) {
  const version = readUserVersion(connection.sqlite);
  const fresh = version === 0;
  const attachmentTargets = captureLegacyAttachmentTargets(connection);
  const initializedConnection = initializeDatabaseConnection(connection, {
    beforeVersionCommit: () => {
      // An interrupted restore still holds the backup's identity; finishing it puts this device's own back.
      const rebound = rebindMemberIdentity && !loadUnfinishedBackupRestore(connection.driver) ? rebindStartupMemberIdentity(connection.driver, connection.dbPath) : null;
      bindParentOrderWriter(connection.driver, loadDesktopLibraryWriterBinding(connection.dbPath));
      migrateDesktopHostProfile(connection, currentHostName, undefined, rebound?.previousDeviceId);
      runDesktopLibraryDataUpgrade(connection, { assetsDir: resolveRuntimeDataPaths().assetsDir,
        attachmentTargets, fresh, hostName: currentHostName, version });
    }
  });
  onCommitted();
  // Renderer drafts and their retry queue do not survive a process restart.
  initializedConnection.sqlite.prepare("DELETE FROM node_version_local_holds WHERE hold_id LIKE 'desktop:%'").run();
  const assetsDir = resolveRuntimeDataPaths().assetsDir;
  ensureReadwiseSourceModeInitialized();
  migrateLegacyReadwiseDeviceConnection();
  publishAttachmentLibraryPathSnapshot({
    assetsDir,
    libraryScope: createHash('sha256').update(initializedConnection.dbPath).digest('hex')
  });
  seedInitialWorkspace(initializedConnection);
  return deferSearchIndex ? initializedConnection : initializeWorkspaceSearchSidecar(initializedConnection);
}

function replaceCorruptedDatabase(error: Error, reportStage?: DatabaseInitStageReporter, deferSearchIndex = false) {
  closeDatabaseConnection();
  const recovery = recoverCorruptedDatabase(resolveDatabasePath());
  console.error('[database] recovered corrupted sqlite database during startup', {
    originalPath: recovery.originalPath,
    recoveredPath: recovery.recoveredPath,
    nextStep: 'restore from a known backup if application data is missing',
    cause: error.message
  });

  reportStage?.('database_recovery_open_connection_start', {
    databasePath: resolveDatabasePath()
  });
  const connection = openDatabaseConnection({
    applyJournalMode: false,
    reportFileNameMigration: (result) => reportDatabaseFileNameMigration(reportStage, result)
  });
  reportStage?.('database_recovery_open_connection_complete', {
    dbPath: connection.dbPath
  });
  reportStage?.('database_recovery_integrity_check_start');
  verifyDatabaseIntegrity(connection.sqlite);
  reportStage?.('database_recovery_integrity_check_complete');
  enableDatabaseWriteAheadLog(connection);
  reportStage?.('database_recovery_schema_init_start');
  const initializedConnection = initializeSchemaWorkspaceAndSearch(connection, resolveDesktopHostName(), deferSearchIndex);
  clearRetiredEditorOperationHistory();
  removeRetiredExternalSearchCache(connection.dbPath);
  reportStage?.('database_recovery_schema_init_complete');
  return initializedConnection;
}

function initializeDatabaseInternal(reportStage?: DatabaseInitStageReporter, options: { deferSearchIndex?: boolean; recovery?: 'startup' | 'fail'; rebindMemberIdentity?: boolean } = {}) {
  const databasePath = resolveDatabasePath();

  try {
    reportStage?.('database_open_connection_start', {
      databasePath
    });
    const connection = openDatabaseConnection({
      applyJournalMode: false,
      reportFileNameMigration: (result) => reportDatabaseFileNameMigration(reportStage, result)
    });
    try {
      reportStage?.('database_open_connection_complete', {
        dbPath: connection.dbPath
      });
      return initializeOpenedDatabase(connection, reportStage, options.deferSearchIndex, options.recovery === 'fail',
        options.rebindMemberIdentity);
    } catch (error) {
      closeDatabaseConnection();
      throw error;
    }
  } catch (error) {
    const corrupted = isDatabaseCorruptionError(error);
    if (corrupted) {
      const sidecars = setAsideDamagedSidecars(databasePath);
      if (sidecars.length > 0) {
        console.error('[database] set aside damaged database files the library can do without', { sidecars, cause: error.message });
        reportStage?.('database_damaged_sidecars_set_aside', { sidecars });
        return initializeDatabaseInternal(reportStage, options);
      }
    }
    if (options.recovery === 'fail') throw error;
    if (isLegacyDatabaseRebuildRequiredError(error)) {
      return rebuildLegacyDevelopmentDatabase(databasePath, reportStage, options.deferSearchIndex);
    }
    // A failed safety snapshot also reports corruption; only the library file itself may be replaced.
    if (!corrupted || !isDatabaseFileDamaged(databasePath)) {
      throw error;
    }

    return replaceCorruptedDatabase(error, reportStage, options.deferSearchIndex);
  }
}

export function initializeDatabase(reportStage?: DatabaseInitStageReporter, options: { deferSearchIndex?: boolean; recovery?: 'startup' | 'fail'; rebindMemberIdentity?: boolean } = {}) {
  const connection = initializeDatabaseInternal(reportStage, options);
  cleanAbandonedRequestSyncFiles(connection);
  try { reconcileFeedSyncState(connection.sqlite); }
  catch (error) { console.error('[feed] could not reconcile Feed sync records', error); }
  notifyDatabaseConnectionReady();
  return connection;
}

function rebuildLegacyDevelopmentDatabase(databasePath: string, reportStage?: DatabaseInitStageReporter, deferSearchIndex = false) {
  reportStage?.('database_legacy_rebuild_start', { databasePath });
  closeDatabaseConnection();
  const snapshot = moveDatabaseToPreRebuildSnapshot(databasePath);
  reportStage?.('database_legacy_rebuild_snapshot_created', snapshot);
  const connection = openDatabaseConnection({
    reportFileNameMigration: (result) => reportDatabaseFileNameMigration(reportStage, result)
  });
  reportStage?.('database_legacy_rebuild_open_connection_complete', { dbPath: connection.dbPath });
  const initializedConnection = initializeSchemaWorkspaceAndSearch(connection, resolveDesktopHostName(), deferSearchIndex);
  clearRetiredEditorOperationHistory();
  removeRetiredExternalSearchCache(connection.dbPath);
  reportStage?.('database_legacy_rebuild_schema_init_complete');
  return initializedConnection;
}
