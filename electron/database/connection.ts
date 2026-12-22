import { createRequire } from 'node:module';
import path from 'node:path';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import { ensureFeedSidecar, FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';
import { FramedSyncPayloadBudget } from '../../lib/core/sync/framedSyncPayloadBudget.js';
import { clearAttachmentLibraryPathSnapshot } from '../attachments/attachmentLibraryPathSnapshot.js';
import { resolveBootstrapLibraryPaths } from '../ipc/libraryPathBootstrap.js';
import { prepareLibraryDirectories } from '../ipc/libraryPathLayout.js';
import { assertLibraryHomeMigrationCanOpenDatabase } from '../ipc/libraryPathMigrationRuntime.js';

import { createBetterSqlite3Driver } from './betterSqlite3Driver.js';
import { migrateDatabaseFileNames, type DatabaseFileNameMigrationResult } from './databaseFileNameMigration.js';
import { resolveSearchDatabasePath as resolveSearchDatabasePathFromDatabasePath } from './databaseFilePaths.js';
import { releaseDesktopNodeIndex } from './desktopNodeIndex.js';
import { bindFramedSyncPayloadBudget } from './framedSyncPayloadBudgetOwner.js';
import { guardBetterSqliteDatabase } from './guardedBetterSqliteDatabase.js';
import { endLibraryConnectionLifetime } from './libraryConnectionLifetime.js';
import { closeRequestSyncReadonlyConnections } from './requestSyncReadonlySnapshot.js';
import { SqliteConnectionCoordinator } from './sqliteConnectionCoordinator.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

export type SqliteDatabase = import('better-sqlite3').Database;

export interface DatabaseConnection {
  driver: DatabaseDriver;
  sqlite: SqliteDatabase;
  dbPath: string;
  searchDbPath: string;
  framedSyncPayloadBudget: FramedSyncPayloadBudget;
}

interface OpenDatabaseConnectionOptions {
  applyJournalMode?: boolean;
  reportFileNameMigration?: (result: DatabaseFileNameMigrationResult) => void;
}

let cachedConnection: DatabaseConnection | null = null;
let databaseUnavailableError: Error | null = null;
const connectionCleanupCallbacks = new Set<() => void>();
const connectionReadyCallbacks = new Set<() => void>();
const mainDatabaseCoordinator = new SqliteConnectionCoordinator();

export function registerDatabaseConnectionCleanup(callback: () => void) {
  connectionCleanupCallbacks.add(callback);
}

export function registerDatabaseConnectionReady(callback: () => void) {
  connectionReadyCallbacks.add(callback);
}

export function notifyDatabaseConnectionReady() {
  for (const callback of connectionReadyCallbacks) callback();
}

function resolveConfiguredDatabasePath(): string {
  return resolveBootstrapLibraryPaths().database_path;
}

export function resolveDatabasePath(): string {
  return cachedConnection?.dbPath ?? resolveConfiguredDatabasePath();
}

export function resolveSearchDatabasePath(databasePath = resolveDatabasePath()): string {
  return resolveSearchDatabasePathFromDatabasePath(databasePath);
}

function attachSearchDatabase(sqlite: SqliteDatabase, searchDbPath: string) {
  sqlite.prepare('ATTACH DATABASE ? AS search').run(searchDbPath);
}

function prepareRawConnection(rawSqlite: SqliteDatabase, dbPath: string, searchDbPath: string, applyJournalMode: boolean) {
  // Stored-source candidates must use the same case conversion as the JS matcher.
  rawSqlite.function('source_search_lower', { deterministic: true, directOnly: true },
    (value: unknown) => typeof value === 'string' ? value.toLowerCase() : null);
  if (applyJournalMode) {
    rawSqlite.pragma('journal_mode = WAL');
  }
  rawSqlite.pragma('foreign_keys = ON');
  attachSearchDatabase(rawSqlite, searchDbPath);
  // Feed rows sync with the library, so every build attaches their database (kept out of backups).
  ensureFeedSidecar(rawSqlite, path.join(path.dirname(dbPath), FEED_SIDECAR_FILE_NAME));
}

export function openDatabaseConnection(options: OpenDatabaseConnectionOptions = {}): DatabaseConnection {
  mainDatabaseCoordinator.assertAccess();
  if (databaseUnavailableError) throw databaseUnavailableError;
  if (cachedConnection) {
    return cachedConnection;
  }
  assertLibraryHomeMigrationCanOpenDatabase();

  const { applyJournalMode = true } = options;
  const libraryPaths = resolveBootstrapLibraryPaths();
  const dbPath = libraryPaths.database_path;
  assertLibraryHomeMigrationCanOpenDatabase(dbPath);
  const searchDbPath = resolveSearchDatabasePath(dbPath);
  prepareLibraryDirectories(libraryPaths);
  migrateDatabaseFileNames(path.dirname(dbPath)).forEach((result) => {
    options.reportFileNameMigration?.(result);
  });

  const rawSqlite = new BetterSqlite3(dbPath);
  try {
    prepareRawConnection(rawSqlite, dbPath, searchDbPath, applyJournalMode);
  } catch (error) {
    // An unfinished connection would keep a damaged file open and stop it from being moved on Windows.
    rawSqlite.close();
    throw error;
  }
  const sqlite = guardBetterSqliteDatabase(rawSqlite, mainDatabaseCoordinator);

  const framedSyncPayloadBudget = new FramedSyncPayloadBudget();
  bindFramedSyncPayloadBudget(rawSqlite, framedSyncPayloadBudget);
  bindFramedSyncPayloadBudget(sqlite, framedSyncPayloadBudget);
  cachedConnection = {
    driver: createBetterSqlite3Driver(sqlite),
    sqlite,
    dbPath,
    searchDbPath,
    framedSyncPayloadBudget
  };
  return cachedConnection;
}

export function getOpenDatabaseConnection() {
  return cachedConnection;
}

export function isCurrentDatabaseConnection(connection: DatabaseConnection) {
  return cachedConnection === connection;
}

export function runWithDatabaseConnectionOwner<T>(execute: () => Promise<T> | T) {
  return mainDatabaseCoordinator.runExclusive(() => execute());
}

export function runWithDatabaseConnectionMaintenance<T>(execute: () => Promise<T> | T) {
  return mainDatabaseCoordinator.runMaintenance(execute);
}

export function markDatabaseConnectionUnavailable(error: Error) {
  databaseUnavailableError = error;
}

export function clearDatabaseConnectionUnavailable() {
  databaseUnavailableError = null;
}

export function enableDatabaseWriteAheadLog(connection: DatabaseConnection) {
  connection.sqlite.pragma('journal_mode = WAL');
}

export function closeDatabaseConnection() {
  mainDatabaseCoordinator.assertCanClose();
  endLibraryConnectionLifetime();
  closeRequestSyncReadonlyConnections();
  cachedConnection?.framedSyncPayloadBudget.close();
  if (cachedConnection) releaseDesktopNodeIndex(cachedConnection.sqlite);
  clearAttachmentLibraryPathSnapshot();
  for (const callback of connectionCleanupCallbacks) {
    callback();
  }
  if (!cachedConnection) {
    return;
  }
  cachedConnection.sqlite.close();
  cachedConnection = null;
}
