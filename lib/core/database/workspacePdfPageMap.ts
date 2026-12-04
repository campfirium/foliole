import type { DatabaseBindParams, DatabaseDriver } from './driver.js';
import { readLastWorkspaceSearchRowId } from './workspaceSearchRowId.js';

/*
 * Neighbor lookup for PDF boundary matches, and the only fast way to address pdf_search rows.
 * Writers change pdf_search and the map in one transaction.
 */
export function refreshWorkspacePdfPageMap(driver: DatabaseDriver) {
  driver.execute('DELETE FROM search.pdf_page_map');
  driver.execute(`INSERT INTO search.pdf_page_map (row_id, node_id, attachment_id, page)
    SELECT rowid, node_id, attachment_id, CAST(page AS INTEGER) FROM search.pdf_search`);
}

function deleteWorkspacePdfSearchRowsMatching(driver: DatabaseDriver, mapFilterSql: string, params?: DatabaseBindParams) {
  driver.transaction(() => {
    driver.execute(`DELETE FROM search.pdf_search
      WHERE rowid IN (SELECT row_id FROM search.pdf_page_map WHERE ${mapFilterSql})`, params);
    driver.execute(`DELETE FROM search.pdf_page_map WHERE ${mapFilterSql}`, params);
  });
}

/** The caller supplies the internal node selection whose indexed rows are removed. */
export function deleteWorkspacePdfSearchRows(driver: DatabaseDriver, nodeIdsSql: string, params?: DatabaseBindParams) {
  deleteWorkspacePdfSearchRowsMatching(driver, `node_id IN (${nodeIdsSql})`, params);
}

/** Only invalidations queued by older libraries still name an attachment instead of its nodes. */
export function deleteWorkspacePdfSearchRowsForAttachment(driver: DatabaseDriver, attachmentId: string) {
  deleteWorkspacePdfSearchRowsMatching(driver, 'attachment_id = ?', [attachmentId]);
}

export function appendWorkspacePdfSearchRows(driver: DatabaseDriver, insertSql: string) {
  driver.transaction(() => {
    const lastRowId = readLastWorkspaceSearchRowId(driver, 'pdf_search');
    driver.execute(insertSql);
    driver.execute(`INSERT INTO search.pdf_page_map (row_id, node_id, attachment_id, page)
      SELECT rowid, node_id, attachment_id, CAST(page AS INTEGER) FROM search.pdf_search WHERE rowid > ?`, [lastRowId]);
  });
}
