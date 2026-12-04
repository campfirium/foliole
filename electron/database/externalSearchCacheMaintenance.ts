import { openDatabaseConnection } from './connection.js';
import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from './externalOpenedDocumentConstants.js';
import { openExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';

/** Opened local files stay searchable; cached documents without a file record are leftovers of earlier builds. */
export function clearUnrecordedOpenedSearchCache() {
  const recordedPaths = JSON.stringify(openDatabaseConnection().driver
    .queryAll<{ absolute_path: string }>('SELECT absolute_path FROM local_files')
    .map((row) => row.absolute_path));
  const db = openExternalSearchCacheDatabase();
  const unrecorded = 'folder_id = ? AND absolute_path NOT IN (SELECT value FROM json_each(?))';
  db.transaction(() => {
    db.prepare(`DELETE FROM external_search_documents WHERE ${unrecorded}`)
      .run(OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID, recordedPaths);
    db.prepare(`DELETE FROM external_search_fts WHERE ${unrecorded}`)
      .run(OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID, recordedPaths);
  })();
}

export function pruneExternalSearchCache(validFolderIds: string[]) {
  const db = openExternalSearchCacheDatabase();
  const placeholders = validFolderIds.map(() => '?').join(', ');
  const deleteDocumentsSql = placeholders
    ? `DELETE FROM external_search_documents WHERE folder_id NOT IN (${placeholders})`
    : 'DELETE FROM external_search_documents';
  const deleteFtsSql = placeholders
    ? `DELETE FROM external_search_fts WHERE folder_id NOT IN (${placeholders})`
    : 'DELETE FROM external_search_fts';
  db.transaction(() => {
    db.prepare(deleteDocumentsSql).run(...validFolderIds);
    db.prepare(deleteFtsSql).run(...validFolderIds);
  })();
}
