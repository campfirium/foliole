import Database from 'better-sqlite3';

import type { DatabaseDriver } from '../../lib/core/database/driver.js';
import type { NativeBackupSettings } from '../../lib/platform/nativeBackupContract.js';

import type { selectBackupRestoreSync } from './backupRestoreSyncSelection.js';

const UNFINISHED_KEY = 'backup_restore_unfinished';

/** Everything the replaced library knew that the restored one still needs before it can be used. */
export interface BackupRestoreCompletion {
  backupSettings: NativeBackupSettings;
  convertImages: boolean;
  restoredAt: string;
  selection: Awaited<ReturnType<typeof selectBackupRestoreSync>>;
  wasLocalReadwiseOwner: boolean;
}

/**
 * Written into the verified copy before it replaces the library, so the two become current in one rename:
 * if the app dies before the restore finishes, the next start finds the remaining work here.
 */
export function markBackupRestoreUnfinished(databasePath: string, completion: BackupRestoreCompletion) {
  const sqlite = new Database(databasePath, { fileMustExist: true });
  try {
    sqlite.prepare(`INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .run(UNFINISHED_KEY, JSON.stringify(completion), completion.restoredAt);
  } finally { sqlite.close(); }
}

export function loadUnfinishedBackupRestore(driver: DatabaseDriver) {
  const row = driver.queryOne<{ value: string }>('SELECT value FROM settings WHERE key = ?', [UNFINISHED_KEY]);
  return row ? JSON.parse(row.value) as BackupRestoreCompletion : null;
}

export function clearUnfinishedBackupRestore(driver: DatabaseDriver) {
  driver.execute('DELETE FROM settings WHERE key = ?', [UNFINISHED_KEY]);
}
