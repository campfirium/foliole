import type { ExternalSearchRow } from './externalSearchCacheSupport.js';

type SqliteDatabase = import('better-sqlite3').Database;

export const EXTERNAL_SEARCH_MODIFIED_AT_COLUMN = `COALESCE((SELECT stored.modified_at FROM external_search_documents stored
  WHERE stored.absolute_path = external_search_fts.absolute_path), external_search_fts.modified_at) AS modified_at`;

export function readExternalSearchFtsRows(db: SqliteDatabase, ftsQuery: string) {
  return db
    .prepare(
      `SELECT
        absolute_path,
        file_name,
        folder_id,
        folder_path,
        relative_path,
        content AS text,
        ${EXTERNAL_SEARCH_MODIFIED_AT_COLUMN},
        bm25(external_search_fts, 8.0, 5.0, 3.0, 1.0) AS rank
       FROM external_search_fts
       WHERE external_search_fts MATCH ?
       ORDER BY rank ASC, modified_at DESC`
    )
    .all(ftsQuery) as ExternalSearchRow[];
}

export function readAdvancedExternalSearchRows(db: SqliteDatabase, advancedQuery: string | null) {
  if (!advancedQuery) {
    return [];
  }
  try {
    return readExternalSearchFtsRows(db, advancedQuery);
  } catch {
    return [];
  }
}

export function mergeExternalSearchRows(rows: ExternalSearchRow[]) {
  const merged = new Map<string, ExternalSearchRow>();
  rows.forEach((row) => {
    const existing = merged.get(row.absolute_path);
    if (!existing || row.rank < existing.rank) {
      merged.set(row.absolute_path, existing ? { ...existing, rank: row.rank } : row);
    }
  });
  return [...merged.values()];
}
