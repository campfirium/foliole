import { retireExternalFolder } from './externalFolderRetirement.js';
import { nextExternalResourceSyncTimestamp } from './externalResourceSyncState.js';
import { isReadwiseExternalFolderId, OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from './managedExternalFolderIds.js';
import { createMigrationDriver } from './migrationDriver.js';
import type { DatabaseMigrationTarget } from './migrationTypes.js';
import { tableExists } from './numberedMigrationHelpers.js';

interface StoredFolderRecord {
  deleted_at: string | null;
  folder_id: string;
  host_name: string | null;
  updated_at: string | null;
}

const STORED_FOLDER_RECORDS_SQL = `
  SELECT id AS folder_id, NULL AS host_name, NULL AS updated_at, NULL AS deleted_at FROM external_search_folders
  UNION ALL
  SELECT config_ref, host_name, NULL, NULL FROM desktop_sources WHERE source_type = 'external'
  UNION ALL
  SELECT object_id, last_modified_by_host_name, updated_at, deleted_at FROM sync_object_state
  WHERE object_type = 'external_folder'`;

/**
 * Earlier desktop builds could store the Opened and Readwise views as external folders.
 * Opened is retired with a synced deletion so other devices drop it too. Readwise documents live
 * under the Readwise folder ids, so those rows are only forgotten here and no deletion is published.
 */
export function migrateManagedExternalFolderRecords(sqlite: DatabaseMigrationTarget) {
  const tables = ['external_search_folders', 'desktop_sources', 'sync_object_state'];
  if (!tables.every((table) => tableExists(sqlite, table))) return;
  const driver = createMigrationDriver(sqlite);
  const records = driver.queryAll<StoredFolderRecord & Record<string, unknown>>(STORED_FOLDER_RECORDS_SQL);
  const opened = records.filter((record) => record.folder_id === OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID);
  if (opened.some((record) => !record.deleted_at)) retireOpenedFolderRecord(sqlite, opened);
  const readwiseIds = new Set(records.map((record) => record.folder_id).filter(isReadwiseExternalFolderId));
  for (const folderId of readwiseIds) forgetReadwiseFolderRecord(sqlite, folderId);
}

function retireOpenedFolderRecord(sqlite: DatabaseMigrationTarget, records: StoredFolderRecord[]) {
  const previousUpdatedAt = records.find((record) => record.updated_at)?.updated_at;
  const hostName = records.find((record) => record.host_name)?.host_name ?? '';
  deleteFolderChangeLog(sqlite, OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID);
  retireExternalFolder(createMigrationDriver(sqlite), OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID,
    nextExternalResourceSyncTimestamp(new Date().toISOString(), previousUpdatedAt), hostName);
}

function forgetReadwiseFolderRecord(sqlite: DatabaseMigrationTarget, folderId: string) {
  sqlite.prepare('DELETE FROM external_search_folders WHERE id = ?').run(folderId);
  sqlite.prepare("DELETE FROM desktop_sources WHERE source_type = 'external' AND config_ref = ?").run(folderId);
  sqlite.prepare("DELETE FROM sync_object_state WHERE object_type = 'external_folder' AND object_id = ?").run(folderId);
  deleteFolderChangeLog(sqlite, folderId);
}

function deleteFolderChangeLog(sqlite: DatabaseMigrationTarget, folderId: string) {
  if (!tableExists(sqlite, 'sync_change_log')) return;
  sqlite.prepare("DELETE FROM sync_change_log WHERE object_type = 'external_folder' AND object_id = ?").run(folderId);
}
