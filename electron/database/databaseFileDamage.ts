import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { FEED_SIDECAR_FILE_NAME } from '../../lib/core/feed/feedSidecarSchema.js';

import { resolveSearchDatabasePath } from './databaseFilePaths.js';
import { isDatabaseCorruptionError, recoverCorruptedDatabase, verifyDatabaseIntegrity } from './integrity.js';

const require = createRequire(import.meta.url);
const BetterSqlite3 = require('better-sqlite3') as typeof import('better-sqlite3');

/** Checks one file on its own: a corruption error from the shared connection does not say which file caused it. */
export function isDatabaseFileDamaged(filePath: string) {
  if (!fs.existsSync(filePath)) return false;
  let sqlite: import('better-sqlite3').Database | null = null;
  try {
    sqlite = new BetterSqlite3(filePath, { fileMustExist: true });
    verifyDatabaseIntegrity(sqlite);
    return false;
  } catch (error) {
    return isDatabaseCorruptionError(error);
  } finally {
    sqlite?.close();
  }
}

/**
 * The search index is rebuilt from the library, and Feed posts come back from the sync group or the
 * next fetch, so a damaged one is moved to `recovery/` and must never cost the library itself.
 */
export function setAsideDamagedSidecars(databasePath: string) {
  const sidecars = [resolveSearchDatabasePath(databasePath), path.join(path.dirname(databasePath), FEED_SIDECAR_FILE_NAME)];
  return sidecars.filter(isDatabaseFileDamaged).map((filePath) => recoverCorruptedDatabase(filePath));
}
