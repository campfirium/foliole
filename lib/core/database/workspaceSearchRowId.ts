import type { DatabaseDriver } from './driver.js';

/** Rows appended after this one are exactly the rows with a greater rowid. */
export function readLastWorkspaceSearchRowId(driver: DatabaseDriver, table: 'node_search' | 'pdf_search') {
  return driver.queryOne<{ row_id: number }>(
    `SELECT rowid AS row_id FROM search.${table} ORDER BY rowid DESC LIMIT 1`
  )?.row_id ?? 0;
}
