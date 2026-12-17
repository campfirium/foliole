import { iterateRows, type DatabaseDriver } from './driver.js';
import { executeFtsSearchPlan } from './ftsSearchExecution.js';
import { buildFtsSearchQueryPlan, matchesFtsSearchFields, type FtsSearchQueryPlan } from './ftsSearchQuery.js';
import { searchAliasWorkspaceCandidates } from './workspaceSearchAliasCandidates.js';
import { buildCrossPagePdfResult, buildNodeResult, buildPdfResult } from './workspaceSearchResultBuilders.js';
import {
  mergeRankedResults,
  sortAndLimitResults,
  type RankedWorkspaceSearchResult,
  type WorkspaceSearchPathQuality
} from './workspaceSearchResults.js';
import {
  crossPagePdfRowMatchesShortTerms,
  loadShortTermNodeRows,
  loadShortTermPdfRows,
  nodeRowMatchesShortTerms,
  pdfRowMatchesShortTerms
} from './workspaceSearchShortTerms.js';
import {
  CONTENT_FALLBACK_SQL,
  NODE_FTS_SQL,
  PDF_CROSS_PAGE_MATCH_SQL,
  PDF_FALLBACK_SQL,
  PDF_FTS_SQL,
  TITLE_FALLBACK_SQL,
  type WorkspacePdfCrossPageSearchRow,
  type WorkspacePdfSearchRow,
  type WorkspaceSearchRow
} from './workspaceSearchSql.js';

export type { WorkspaceSearchResult } from './workspaceSearchResults.js';

/** Turns each matching row into its result before reading the next, so only one row's full text is held at a time. */
function collectRowResults<Row>(rows: Iterable<Row>, toResult: (row: Row) => RankedWorkspaceSearchResult | null) {
  const results: RankedWorkspaceSearchResult[] = [];
  for (const row of rows) {
    const result = toResult(row);
    if (result) results.push(result);
  }
  return results;
}

function loadFallbackNodeMatches(driver: DatabaseDriver, query: string) {
  const titleMatches = collectRowResults(iterateRows<WorkspaceSearchRow>(driver, TITLE_FALLBACK_SQL, [query]), (row) => ({
    ...buildNodeResult({ ...row, rank: 10 }, query, 'fallback'),
    rank: 10
  }));
  const contentMatches = collectRowResults(iterateRows<WorkspaceSearchRow>(driver, CONTENT_FALLBACK_SQL, [query, query]), (row) => ({
    ...buildNodeResult({ ...row, rank: 100 }, query, 'fallback'),
    rank: 100
  }));
  return [...titleMatches, ...contentMatches];
}

function loadFallbackPdfMatches(driver: DatabaseDriver, query: string) {
  return collectRowResults(iterateRows<WorkspacePdfSearchRow>(driver, PDF_FALLBACK_SQL, [query]), (row) => {
    const result = buildPdfResult({ ...row, rank: 100 }, query, 'fallback');
    return result && { ...result, rank: 100 };
  });
}

function loadFtsNodeMatches(
  driver: DatabaseDriver,
  ftsQuery: string,
  highlightQuery: string,
  pathQuality: WorkspaceSearchPathQuality,
  shortTerms: string[] = [],
  queryPlan?: FtsSearchQueryPlan
) {
  return collectRowResults(iterateRows<WorkspaceSearchRow>(driver, NODE_FTS_SQL, [ftsQuery]), (row) =>
    (shortTerms.length === 0 || nodeRowMatchesShortTerms(row, shortTerms))
      && (!queryPlan?.expandedExpression || matchesFtsSearchFields([row.title, row.path, row.content], queryPlan))
      ? buildNodeResult(row, highlightQuery, pathQuality, queryPlan?.aliasSpellings, queryPlan?.triggerSpellings)
      : null);
}

function loadFtsPdfMatches(
  driver: DatabaseDriver,
  ftsQuery: string,
  highlightQuery: string,
  pathQuality: WorkspaceSearchPathQuality,
  shortTerms: string[] = [],
  queryPlan?: FtsSearchQueryPlan
) {
  return collectRowResults(iterateRows<WorkspacePdfSearchRow>(driver, PDF_FTS_SQL, [ftsQuery]), (row) =>
    (shortTerms.length === 0 || pdfRowMatchesShortTerms(row, shortTerms))
      && (!queryPlan?.expandedExpression || matchesFtsSearchFields([row.title, row.path, row.text], queryPlan))
      ? buildPdfResult(row, highlightQuery, pathQuality, queryPlan?.aliasSpellings, queryPlan?.triggerSpellings)
      : null);
}

function loadCrossPagePdfMatches(driver: DatabaseDriver, query: string, shortTerms: string[] = []) {
  if (query.length <= 1) {
    return [];
  }
  const tailLength = query.length - 1;
  return collectRowResults(
    iterateRows<WorkspacePdfCrossPageSearchRow>(driver, PDF_CROSS_PAGE_MATCH_SQL, [tailLength, tailLength, tailLength, tailLength, tailLength, query, query]),
    (row) => shortTerms.length === 0 || crossPagePdfRowMatchesShortTerms(row, shortTerms) ? buildCrossPagePdfResult(row, query) : null
  );
}

function loadAdvancedFtsWorkspaceMatches(driver: DatabaseDriver, queryPlan: FtsSearchQueryPlan) {
  if (!queryPlan.advancedQuery) {
    return [];
  }
  try {
    return [
      ...loadFtsNodeMatches(driver, queryPlan.advancedQuery, queryPlan.highlightQuery, 'term', [], queryPlan),
      ...loadFtsPdfMatches(driver, queryPlan.advancedQuery, queryPlan.highlightQuery, 'term', [], queryPlan)
    ];
  } catch {
    return [];
  }
}

function loadTermFtsWorkspaceMatches(driver: DatabaseDriver, queryPlan: FtsSearchQueryPlan) {
  if (!queryPlan.termQuery) {
    return [];
  }
  try {
    return [
      ...loadFtsNodeMatches(driver, queryPlan.termQuery, queryPlan.ftsTerms[0] ?? queryPlan.highlightQuery, 'term', queryPlan.shortTerms),
      ...loadFtsPdfMatches(driver, queryPlan.termQuery, queryPlan.ftsTerms[0] ?? queryPlan.highlightQuery, 'term', queryPlan.shortTerms)
    ];
  } catch {
    return [];
  }
}

function loadPairFtsWorkspaceMatches(driver: DatabaseDriver, queryPlan: FtsSearchQueryPlan) {
  return queryPlan.pairQueries.flatMap((pairQuery, index) => {
    const highlightQuery = queryPlan.pairPhrases[index] ?? queryPlan.highlightQuery;
    try {
      return [
        ...loadFtsNodeMatches(driver, pairQuery, highlightQuery, 'pair', queryPlan.shortTerms),
        ...loadFtsPdfMatches(driver, pairQuery, highlightQuery, 'pair', queryPlan.shortTerms)
      ];
    } catch {
      return [];
    }
  });
}

function loadShortTermFallbackMatches(driver: DatabaseDriver, queryPlan: FtsSearchQueryPlan) {
  if (queryPlan.ftsTerms.length >= 2 || queryPlan.shortTerms.length === 0) {
    return [];
  }
  const highlightQuery = queryPlan.shortTerms[0] ?? queryPlan.normalizedQuery;
  return [
    ...collectRowResults(loadShortTermNodeRows(driver, queryPlan.shortTerms), (row) => buildNodeResult(row, highlightQuery, 'fallback')),
    ...collectRowResults(loadShortTermPdfRows(driver, queryPlan.shortTerms), (row) => buildPdfResult(row, highlightQuery, 'fallback'))
  ];
}

function loadLiteralFtsWorkspaceMatches(driver: DatabaseDriver, queryPlan: FtsSearchQueryPlan) {
  try {
    return [
      ...loadFtsNodeMatches(driver, queryPlan.literalQuery, queryPlan.normalizedQuery, 'literal', queryPlan.shortTerms, queryPlan),
      ...loadFtsPdfMatches(driver, queryPlan.literalQuery, queryPlan.normalizedQuery, 'literal', queryPlan.shortTerms, queryPlan)
    ];
  } catch {
    return null;
  }
}

export function searchWorkspace(driver: DatabaseDriver, query: string, aliases: string[][] = []) {
  const plan = buildFtsSearchQueryPlan(query, aliases);
  if (plan.expandedExpression) return searchAliasWorkspaceCandidates(driver, plan);
  return executeFtsSearchPlan(query, {
    finalizeResults: sortAndLimitResults,
    loadAdvancedMatches: (queryPlan) => loadAdvancedFtsWorkspaceMatches(driver, queryPlan),
    loadLiteralFallbackMatches: (queryPlan) => loadFallbackNodeMatches(driver, queryPlan.normalizedQuery),
    loadLiteralMatches: (queryPlan) => loadLiteralFtsWorkspaceMatches(driver, queryPlan),
    loadPairMatches: (queryPlan) => loadPairFtsWorkspaceMatches(driver, queryPlan),
    loadPostTermFallbackMatches: (queryPlan) => [
      ...loadFallbackPdfMatches(driver, queryPlan.normalizedQuery),
      ...loadCrossPagePdfMatches(driver, queryPlan.normalizedQuery, queryPlan.shortTerms)
    ],
    loadShortQueryMatches: (queryPlan) => [
      ...loadFallbackNodeMatches(driver, queryPlan.normalizedQuery),
      ...loadFallbackPdfMatches(driver, queryPlan.normalizedQuery)
    ],
    loadShortTermFallbackMatches: (queryPlan) => loadShortTermFallbackMatches(driver, queryPlan),
    loadTermMatches: (queryPlan) => loadTermFtsWorkspaceMatches(driver, queryPlan),
    mergeResults: mergeRankedResults
  }, aliases);
}
