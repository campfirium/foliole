import { executeFtsSearchPlan } from '../../lib/core/database/ftsSearchExecution.js';
import { buildFtsSearchQueryPlan, type FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';

import { createExternalSourceLocator } from './externalDocumentCatalog.js';
import { OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID, OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH } from './externalOpenedDocumentConstants.js';
import type { ExternalSearchRow } from './externalSearchCacheSupport.js';
import { matchExternalSearchHits, scanExternalSearchHits, type ExternalSearchHit } from './externalSearchHits.js';
import type { ExternalHitResolver } from './externalSearchResolvedHits.js';

const LOCAL_KINDS = ['external', 'opened'] as const;
const FILE_TEXT = `external_search.path || ' ' || external_search.content`;
const CONTAINS = `(instr(lower(external_search.path), ?) > 0 OR instr(lower(external_search.content), ?) > 0)`;

function toOpenedRow(hit: ExternalSearchHit): ExternalSearchRow {
  const file = JSON.parse(hit.metadata ?? '{}') as { absolutePath: string; fileName: string; modifiedAt: string | null;
    lastOpenedAt: string };
  return {
    absolute_path: file.absolutePath, file_name: file.fileName, folder_id: OPENED_EXTERNAL_DOCUMENTS_FOLDER_ID,
    folder_path: OPENED_EXTERNAL_DOCUMENTS_FOLDER_PATH, modified_at: file.modifiedAt ?? file.lastOpenedAt,
    rank: hit.rank, relative_path: file.absolutePath, text: hit.content
  };
}

/** Rows for folders on this device and for opened files, best match first and newest first within a rank. */
function createLocalRowReader(resolve: ExternalHitResolver) {
  const locate = createExternalSourceLocator();
  // A file kept in a configured folder is found through that folder, whose stored text is the one kept current.
  const isStandalone = (row: ExternalSearchRow) => !locate(row.absolute_path);
  return function read(hits: ExternalSearchHit[]): ExternalSearchRow[] {
    const placed = resolve(hits.filter((hit) => hit.kind === 'external')).flatMap(({ facts, hit, origin }) =>
      origin.type === 'local' ? [{
        absolute_path: origin.absolutePath, file_name: facts.file_name, folder_id: facts.folder_id,
        folder_path: origin.folderPath, modified_at: facts.source_modified_at, rank: hit.rank,
        relative_path: facts.relative_path, text: hit.content
      }] : []);
    return [...placed, ...hits.filter((hit) => hit.kind === 'opened').map(toOpenedRow).filter(isStandalone)]
      .sort((left, right) => left.rank - right.rank || right.modified_at.localeCompare(left.modified_at));
  };
}

function matchSafely(ftsQuery: string | null) {
  if (!ftsQuery) return [];
  try {
    return matchExternalSearchHits(LOCAL_KINDS, ftsQuery);
  } catch {
    return [];
  }
}

function termHits(plan: FtsSearchQueryPlan) {
  const hits = matchSafely(plan.termQuery);
  return hits.filter((hit) => plan.shortTerms.every((term) => `${hit.path} ${hit.content}`.toLowerCase().includes(term)));
}

function containsAny(terms: string[], rank: number) {
  return scanExternalSearchHits(LOCAL_KINDS, terms.map(() => CONTAINS).join(' OR '),
    terms.flatMap((term) => [term, term]), rank);
}

function containsEvery(terms: string[], rank: number) {
  return scanExternalSearchHits(LOCAL_KINDS,
    terms.map(() => `instr(lower(${FILE_TEXT}), ?) > 0`).join(' AND '), terms, rank);
}

function combinedTermHits(plan: FtsSearchQueryPlan) {
  const terms = [...plan.ftsTerms, ...plan.shortTerms];
  return plan.advancedQuery || terms.length <= 1 ? [] : containsEvery(terms, 925);
}

function mergeByAddress(rows: ExternalSearchRow[]) {
  const merged = new Map<string, ExternalSearchRow>();
  for (const row of rows) {
    const existing = merged.get(row.absolute_path);
    if (!existing || row.rank < existing.rank) {
      merged.set(row.absolute_path, existing ? { ...existing, rank: row.rank } : row);
    }
  }
  return [...merged.values()];
}

export function searchLocalExternalRows(query: string, aliases: string[][], resolve: ExternalHitResolver) {
  if (!buildFtsSearchQueryPlan(query, aliases).normalizedQuery) return [];
  const read = createLocalRowReader(resolve);
  return executeFtsSearchPlan(query, {
    finalizeResults: (results) => results,
    loadAdvancedMatches: (plan) => read(matchSafely(plan.advancedQuery)),
    loadLiteralMatches: (plan) => read(matchExternalSearchHits(LOCAL_KINDS, plan.literalQuery)),
    loadPairMatches: (plan) => plan.pairQueries.flatMap((pairQuery) => read(matchSafely(pairQuery))),
    loadPostTermFallbackMatches: (plan) => [
      ...read(combinedTermHits(plan)),
      ...(plan.expandedExpression ? read(containsAny(plan.aliasSpellings, 500)) : [])
    ],
    loadShortQueryMatches: (plan) => read(containsAny([plan.normalizedQuery], 1000)),
    loadShortTermFallbackMatches: (plan) => plan.ftsTerms.length >= 2 || plan.shortTerms.length === 0
      ? [] : read(containsEvery(plan.shortTerms, 950)),
    loadTermMatches: (plan) => read(termHits(plan)),
    mergeResults: mergeByAddress
  }, aliases);
}
