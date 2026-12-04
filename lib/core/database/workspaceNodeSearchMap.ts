import type { DatabaseBindParams, DatabaseDriver } from './driver.js';
import { readLastWorkspaceSearchRowId } from './workspaceSearchRowId.js';

/*
 * FTS5 can only find a row quickly by rowid, so every node_search row is addressed through this map.
 * Writers change node_search and the map in one transaction.
 */
export function refreshWorkspaceNodeSearchMap(driver: DatabaseDriver) {
  driver.execute('DELETE FROM search.node_search_map');
  driver.execute('INSERT INTO search.node_search_map (row_id, node_id) SELECT rowid, node_id FROM search.node_search');
}

/** The caller supplies the internal node selection whose indexed rows are removed. */
export function deleteWorkspaceNodeSearchRows(driver: DatabaseDriver, nodeIdsSql: string, params?: DatabaseBindParams) {
  driver.transaction(() => {
    driver.execute(`DELETE FROM search.node_search
      WHERE rowid IN (SELECT row_id FROM search.node_search_map WHERE node_id IN (${nodeIdsSql}))`, params);
    driver.execute(`DELETE FROM search.node_search_map WHERE node_id IN (${nodeIdsSql})`, params);
  });
}

export function appendWorkspaceNodeSearchRows(driver: DatabaseDriver, insertSql: string) {
  driver.transaction(() => {
    const lastRowId = readLastWorkspaceSearchRowId(driver, 'node_search');
    driver.execute(insertSql);
    driver.execute(`INSERT INTO search.node_search_map (row_id, node_id)
      SELECT rowid, node_id FROM search.node_search WHERE rowid > ?`, [lastRowId]);
  });
}
