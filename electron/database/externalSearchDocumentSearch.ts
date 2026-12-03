import { executeFtsSearchPlan } from '../../lib/core/database/ftsSearchExecution.js';
import { buildFtsSearchQueryPlan, matchesFtsSearchFields, type FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';
import { searchStoredSources } from '../../lib/core/database/storedSourceSearch.js';

import { openDatabaseConnection } from './connection.js';
import { loadDesktopSourceByConfig, resolveDesktopSourceAddress } from './desktopSources.js';
import {
  isExternalDocumentVisible,
  resolveImportedNodeIdForExternalDocument
} from './externalDocumentImportVisibility.js';
import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID } from './externalOpenedDocumentConstants.js';
import { readAliasFallbackExternalRows } from './externalSearchAliasFallback.js';
import { openExternalSearchCacheDatabase } from './externalSearchCacheDatabase.js';
import { type ExternalSearchRow, toExternalResult } from './externalSearchCacheSupport.js';
import { searchExternalMirrorDocuments } from './externalSearchMirrorSearch.js';
import {
  EXTERNAL_SEARCH_MODIFIED_AT_COLUMN,
  mergeExternalSearchRows,
  readAdvancedExternalSearchRows,
  readExternalSearchFtsRows
} from './externalSearchQueryRows.js';
import { searchReadwiseExternalDocuments } from './readwiseManagedExternalDocuments.js';

function readShortExternalSearchRows(db: import('better-sqlite3').Database, normalizedQuery: string) {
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
        1000 AS rank
       FROM external_search_fts
       WHERE (instr(lower(file_name), ?) > 0
          OR instr(lower(relative_path), ?) > 0
          OR instr(lower(content), ?) > 0)
       ORDER BY modified_at DESC`
    )
    .all(normalizedQuery, normalizedQuery, normalizedQuery) as ExternalSearchRow[];
}

function readExternalSearchFtsRowsSafely(db: import('better-sqlite3').Database, ftsQuery: string | null) {
  if (!ftsQuery) {
    return [];
  }
  try {
    return readExternalSearchFtsRows(db, ftsQuery);
  } catch {
    return [];
  }
}

function readTermExternalSearchRows(db: import('better-sqlite3').Database, queryPlan: FtsSearchQueryPlan) {
  const rows = readExternalSearchFtsRowsSafely(db, queryPlan.termQuery);
  if (queryPlan.shortTerms.length === 0) {
    return rows;
  }
  return rows.filter((row) => queryPlan.shortTerms.every((term) =>
    `${row.file_name} ${row.relative_path} ${row.text}`.toLowerCase().includes(term)
  ));
}

function readPairExternalSearchRows(db: import('better-sqlite3').Database, queryPlan: FtsSearchQueryPlan) {
  return queryPlan.pairQueries.flatMap((pairQuery) => readExternalSearchFtsRowsSafely(db, pairQuery));
}

function readShortTermExternalSearchRows(db: import('better-sqlite3').Database, queryPlan: FtsSearchQueryPlan) {
  if (queryPlan.ftsTerms.length >= 2 || queryPlan.shortTerms.length === 0) {
    return [];
  }
  const clauses = queryPlan.shortTerms.map(() =>
    `instr(lower(file_name || ' ' || relative_path || ' ' || content), ?) > 0`
  );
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
        950 AS rank
       FROM external_search_fts
       WHERE ${clauses.join(' AND ')}
       ORDER BY modified_at DESC`
    )
    .all(...queryPlan.shortTerms) as ExternalSearchRow[];
}

function readCombinedTermFallbackExternalSearchRows(db: import('better-sqlite3').Database, queryPlan: FtsSearchQueryPlan) {
  if (queryPlan.advancedQuery) {
    return [];
  }
  const terms = [...queryPlan.ftsTerms, ...queryPlan.shortTerms];
  if (terms.length <= 1) {
    return [];
  }
  const clauses = terms.map(() =>
    `instr(lower(file_name || ' ' || relative_path || ' ' || content), ?) > 0`
  );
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
        925 AS rank
       FROM external_search_fts
       WHERE ${clauses.join(' AND ')}
       ORDER BY modified_at DESC`
    )
    .all(...terms) as ExternalSearchRow[];
}

function resolveCurrentExternalSearchRow(row: ExternalSearchRow) {
  if (row.folder_id === OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID) return row;
  const source = loadDesktopSourceByConfig('external', row.folder_id);
  if (!source) return null;
  const absolutePath = resolveDesktopSourceAddress(
    source.source_ref,
    row.relative_path,
    { requireAvailableRoot: false }
  );
  return absolutePath ? { ...row, absolute_path: absolutePath, folder_path: source.root_path } : null;
}

export function searchExternalDocuments(query: string, aliases: string[][] = []) {
  const db = openExternalSearchCacheDatabase();
  const queryPlan = buildFtsSearchQueryPlan(query, aliases);
  const rows = executeFtsSearchPlan(query, {
    finalizeResults: (results) => results,
    loadAdvancedMatches: (plan) => readAdvancedExternalSearchRows(db, plan.advancedQuery),
    loadLiteralMatches: (plan) => readExternalSearchFtsRows(db, plan.literalQuery),
    loadPairMatches: (plan) => readPairExternalSearchRows(db, plan),
    loadPostTermFallbackMatches: (plan) => [
      ...readCombinedTermFallbackExternalSearchRows(db, plan),
      ...readAliasFallbackExternalRows(db, plan)
    ],
    loadShortQueryMatches: (plan) => readShortExternalSearchRows(db, plan.normalizedQuery),
    loadShortTermFallbackMatches: (plan) => readShortTermExternalSearchRows(db, plan),
    loadTermMatches: (plan) => readTermExternalSearchRows(db, plan),
    mergeResults: mergeExternalSearchRows
  }, aliases);
  if (!queryPlan.normalizedQuery) {
    return [];
  }
  const localRows = rows.flatMap((row) => {
    const resolved = resolveCurrentExternalSearchRow(row);
    return resolved ? [resolved] : [];
  });
  const storedCandidates = searchStoredSources(openDatabaseConnection().driver, 'external', queryPlan);
  return [
    ...localRows
      .filter((row) => isExternalDocumentVisible(row.absolute_path)
        && (!queryPlan.expandedExpression || matchesFtsSearchFields([row.file_name, row.relative_path, row.text], queryPlan)))
      .map((row) =>
        toExternalResult(row, queryPlan.highlightQuery, resolveImportedNodeIdForExternalDocument(row.absolute_path), queryPlan)
      ),
    ...searchExternalMirrorDocuments(queryPlan, storedCandidates).map((row) =>
      toExternalResult(row, queryPlan.highlightQuery, null, queryPlan)
    ),
    ...searchReadwiseExternalDocuments(queryPlan, storedCandidates)
  ];
}
