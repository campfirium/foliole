import { iterateRows, type DatabaseDriver } from './driver.js';
import { matchesFtsSearchFields, type FtsSearchQueryPlan } from './ftsSearchQuery.js';
import { buildCrossPagePdfResult, buildNodeResult, buildPdfResult } from './workspaceSearchResultBuilders.js';
import {
  mergeRankedResults, sortAndLimitResults, type RankedWorkspaceSearchResult, type WorkspaceSearchPathQuality
} from './workspaceSearchResults.js';
import {
  NODE_INDEX_COLUMNS, PDF_INDEX_COLUMNS, PDF_CROSS_PAGE_MATCH_SQL,
  type WorkspaceSearchRow, type WorkspacePdfSearchRow, type WorkspacePdfCrossPageSearchRow
} from './workspaceSearchSql.js';

type Candidate<Row> = Row & { quality: WorkspaceSearchPathQuality };
const QUALITY = { literal: 0, pair: 1, term: 2, fallback: 3 };

function* readFtsCandidates<Row>(driver: DatabaseDriver, table: string, columns: string, plan: FtsSearchQueryPlan, weights: string): Generator<Candidate<Row>> {
  const select = `SELECT ${columns}, bm25(${table}, ${weights}) AS rank`;
  // Keep the original literal ranking while fetching both FTS branches together.
  try {
    yield* iterateRows<Candidate<Row>>(driver, `${select}, 'literal' AS quality
      FROM search.${table} WHERE ${table} MATCH ? UNION ALL
      ${select}, 'term' AS quality FROM search.${table} WHERE ${table} MATCH ? ORDER BY quality, rank ASC, updated_at DESC`,
    [plan.literalQuery, plan.advancedQuery]);
  } catch {
    // Each existing FTS branch may be unsupported independently (e.g. a short phrase).
    for (const [query, quality] of [[plan.literalQuery, 'literal'], [plan.advancedQuery, 'term']] as const) {
      try {
        yield* iterateRows<Candidate<Row>>(driver, `${select}, '${quality}' AS quality
          FROM search.${table} WHERE ${table} MATCH ?`, [query]);
      } catch { /* this branch is unsupported */ }
    }
  }
}

/**
 * Keeps, for each key, the result of the best row seen so far (lower quality, then lower rank; the first wins ties),
 * turning a row into its result as it arrives so only one row's full text is held at a time.
 */
function collectBestCandidates<Row extends { rank: number }>(
  rows: Iterable<Candidate<Row>>,
  key: (row: Candidate<Row>) => string,
  toResult: (row: Candidate<Row>) => RankedWorkspaceSearchResult | null
) {
  const best = new Map<string, { quality: WorkspaceSearchPathQuality; rank: number; result: RankedWorkspaceSearchResult | null }>();
  for (const row of rows) {
    const id = key(row);
    const previous = best.get(id);
    if (!previous || QUALITY[row.quality] < QUALITY[previous.quality]
      || (row.quality === previous.quality && Number(row.rank) < previous.rank)) {
      best.set(id, { quality: row.quality, rank: Number(row.rank), result: toResult(row) });
    }
  }
  return [...best.values()].flatMap((entry) => entry.result ? [entry.result] : []);
}

function nodeCandidates(driver: DatabaseDriver, plan: FtsSearchQueryPlan) {
  const clauses = plan.aliasSpellings.map(() => 'instr(lower(title), ?) > 0 OR instr(lower(content), ?) > 0');
  function* rows() {
    yield* readFtsCandidates<WorkspaceSearchRow>(driver, 'node_search', NODE_INDEX_COLUMNS, plan, '8.0, 2.0, 1.0');
    yield* iterateRows<Candidate<WorkspaceSearchRow>>(driver, `SELECT ${NODE_INDEX_COLUMNS}, 500 AS rank, 'fallback' AS quality
      FROM search.node_search WHERE ${clauses.join(' OR ')}`, plan.aliasSpellings.flatMap((term) => [term, term]));
  }
  return collectBestCandidates(rows(), (row) => row.id, (row) => matchesFtsSearchFields(row.quality === 'fallback'
    ? [row.title, row.content] : [row.title, row.path, row.content], plan)
    ? buildNodeResult(row, plan.highlightQuery, row.quality, plan.aliasSpellings, plan.triggerSpellings, plan)
    : null);
}

function pdfCandidates(driver: DatabaseDriver, plan: FtsSearchQueryPlan) {
  const terms = [plan.normalizedQuery, ...plan.aliasSpellings];
  const clauses = terms.map(() => 'instr(lower(text), ?) > 0');
  function* rows() {
    yield* readFtsCandidates<WorkspacePdfSearchRow>(driver, 'pdf_search', PDF_INDEX_COLUMNS, plan, '4.0, 2.0, 1.0');
    yield* iterateRows<Candidate<WorkspacePdfSearchRow>>(driver, `SELECT ${PDF_INDEX_COLUMNS},
      CASE WHEN instr(lower(text), ?) > 0 THEN 100 ELSE 500 END AS rank, 'fallback' AS quality
      FROM search.pdf_search WHERE ${clauses.join(' OR ')}`, [plan.normalizedQuery, ...terms]);
  }
  return collectBestCandidates(rows(), (row) => `${row.id}:${row.attachment_id}:${row.page}`,
    (row) => matchesFtsSearchFields(row.quality === 'fallback' ? [row.text] : [row.title, row.path, row.text], plan)
      ? buildPdfResult(row, plan.highlightQuery, row.quality, plan.aliasSpellings, plan.triggerSpellings, plan)
      : null);
}

function crossPageResults(driver: DatabaseDriver, plan: FtsSearchQueryPlan) {
  if (plan.normalizedQuery.length <= 1) return [];
  const length = plan.normalizedQuery.length - 1;
  const results: RankedWorkspaceSearchResult[] = [];
  for (const row of iterateRows<WorkspacePdfCrossPageSearchRow>(driver, PDF_CROSS_PAGE_MATCH_SQL,
    [length, length, length, length, length, plan.normalizedQuery, plan.normalizedQuery])) {
    results.push(buildCrossPagePdfResult(row, plan.normalizedQuery));
  }
  return results;
}

export function searchAliasWorkspaceCandidates(driver: DatabaseDriver, plan: FtsSearchQueryPlan) {
  return sortAndLimitResults(mergeRankedResults([...nodeCandidates(driver, plan), ...pdfCandidates(driver, plan), ...crossPageResults(driver, plan)]));
}
