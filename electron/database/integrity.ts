import fs from 'node:fs';
import path from 'node:path';

export type SqliteDatabase = import('better-sqlite3').Database;

export const SQLITE_RECOVERY_SUFFIXES = ['', '-shm', '-wal', '-journal'];
const SQLITE_CORRUPTION_PATTERN =
  /SQLITE_CORRUPT|SQLITE_NOTADB|database disk image is malformed|file is encrypted or is not a database|file is not a database|malformed database schema|not a database/i;

export class DatabaseIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseIntegrityError';
  }
}

/** The library file itself cannot be read. Startup stops here and never puts an empty library in its place. */
export class LibraryFileDamagedError extends Error {
  // No parameter property: Node runs this file directly in strip-only mode for the maintenance scripts.
  readonly databasePath: string;

  constructor(databasePath: string, cause: unknown) {
    super(`The library file is damaged: ${databasePath}`, { cause });
    this.databasePath = databasePath;
    this.name = 'LibraryFileDamagedError';
  }
}

export interface DatabaseRecoveryResult {
  originalPath: string;
  recoveredPath: string;
}

export interface DatabasePreRebuildSnapshotResult {
  originalPath: string;
  snapshotPath: string;
}

export function verifyDatabaseIntegrity(sqlite: SqliteDatabase) {
  const quickCheck = sqlite.prepare('PRAGMA quick_check(1)').pluck().get();
  if (quickCheck !== 'ok') {
    throw new DatabaseIntegrityError(`sqlite quick_check failed: ${String(quickCheck ?? 'unknown')}`);
  }
}

export function isDatabaseCorruptionError(error: unknown): error is Error {
  return error instanceof DatabaseIntegrityError ||
    (error instanceof Error && SQLITE_CORRUPTION_PATTERN.test(error.message));
}

export function recoverCorruptedDatabase(
  databasePath: string,
  now = new Date()
): DatabaseRecoveryResult {
  const resolvedDatabasePath = path.resolve(databasePath);
  const recoveredPath = buildCorruptedDatabasePath(resolvedDatabasePath, now);

  if (!fs.existsSync(resolvedDatabasePath)) {
    throw new Error(`sqlite database does not exist: ${resolvedDatabasePath}`);
  }

  fs.mkdirSync(path.dirname(recoveredPath), { recursive: true });
  for (const suffix of SQLITE_RECOVERY_SUFFIXES) {
    moveIfPresent(`${resolvedDatabasePath}${suffix}`, `${recoveredPath}${suffix}`);
  }

  return {
    originalPath: resolvedDatabasePath,
    recoveredPath
  };
}

export function buildCorruptedDatabasePath(databasePath: string, now = new Date()) {
  const resolvedDatabasePath = path.resolve(databasePath);
  return path.join(path.dirname(resolvedDatabasePath), 'recovery', recoveryFileName(resolvedDatabasePath, now));
}

export function moveDatabaseToPreRebuildSnapshot(
  databasePath: string,
  now = new Date()
): DatabasePreRebuildSnapshotResult {
  const resolvedDatabasePath = path.resolve(databasePath);
  const snapshotPath = path.join(
    path.dirname(resolvedDatabasePath),
    'pre-rebuild',
    timestamp(now),
    path.basename(resolvedDatabasePath)
  );

  if (!fs.existsSync(resolvedDatabasePath)) {
    throw new Error(`sqlite database does not exist: ${resolvedDatabasePath}`);
  }

  fs.mkdirSync(path.dirname(snapshotPath), { recursive: true });
  for (const suffix of SQLITE_RECOVERY_SUFFIXES) {
    moveIfPresent(`${resolvedDatabasePath}${suffix}`, `${snapshotPath}${suffix}`);
  }

  return {
    originalPath: resolvedDatabasePath,
    snapshotPath
  };
}

function moveIfPresent(sourcePath: string, targetPath: string) {
  if (!fs.existsSync(sourcePath)) {
    return;
  }
  fs.renameSync(sourcePath, targetPath);
}

function recoveryFileName(databasePath: string, now: Date) {
  const extension = path.extname(databasePath) || '.db';
  const stem = path.basename(databasePath, extension);
  return `${stem}-corrupt-${timestamp(now)}${extension}`;
}

function timestamp(now: Date) {
  return now.toISOString().replace(/[:.]/g, '-');
}
