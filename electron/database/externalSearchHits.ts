import type { DatabaseRow } from '../../lib/core/database/driver.js';
import type { ExternalSearchEntryKind } from '../../lib/core/database/externalSearchIndex.js';
import type { FtsSearchQueryPlan } from '../../lib/core/database/ftsSearchQuery.js';

import { openDatabaseConnection } from './connection.js';

/** One matching row of the sidecar index; where it comes from is resolved against the main library afterwards. */
export interface ExternalSearchHit extends DatabaseRow {
  content: string;
  heading: string;
  kind: ExternalSearchEntryKind;
  metadata: string | null;
  path: string;
  rank: number;
  row_id: number;
  source_key: string;
  title: string;
}

const HIT_COLUMNS = `m.row_id, m.kind, m.source_key, m.metadata,
  external_search.title, external_search.path, external_search.content, external_search.heading`;

/** False until the maintenance worker has created the index; searches then find nothing external yet. */
export function hasExternalSearchTables() {
  const columns = openDatabaseConnection().driver.queryAll<{ name: string }>(
    "SELECT name FROM pragma_table_info('external_search', 'search')");
  return columns.some((column) => column.name === 'heading');
}

function kindFilter(kinds: readonly ExternalSearchEntryKind[]) {
  return `m.kind IN (${kinds.map(() => '?').join(', ')})`;
}

export function matchExternalSearchHits(kinds: readonly ExternalSearchEntryKind[], ftsQuery: string) {
  return openDatabaseConnection().driver.queryAll<ExternalSearchHit>(
    `SELECT ${HIT_COLUMNS}, bm25(external_search, 8.0, 4.0, 1.0, 0.0) AS rank
     FROM search.external_search CROSS JOIN search.external_search_map m ON m.row_id = external_search.rowid
     WHERE external_search MATCH ? AND ${kindFilter(kinds)}`, [ftsQuery, ...kinds]);
}

/** Walks every indexed article of these kinds; the kind index keeps other kinds' bodies unread. */
export function scanExternalSearchHits(
  kinds: readonly ExternalSearchEntryKind[], where: string, params: string[], rank: number
) {
  return openDatabaseConnection().driver.queryAll<ExternalSearchHit>(
    `SELECT ${HIT_COLUMNS}, ${Math.trunc(rank)} AS rank
     FROM search.external_search_map m CROSS JOIN search.external_search ON external_search.rowid = m.row_id
     WHERE ${kindFilter(kinds)} AND (${where})`, [...kinds, ...params]);
}

/** Any query word or spelling, as a word match or anywhere in the text: the recall of mirrored and removed sources. */
export function searchAnyTermExternalHits(kind: ExternalSearchEntryKind, plan: FtsSearchQueryPlan) {
  if (!plan.normalizedQuery) return [];
  const terms = [...new Set([plan.normalizedQuery, ...plan.aliasSpellings,
    ...plan.queryTokens.filter((term) => !['AND', 'OR', 'NOT'].includes(term)).map((term) => term.toLowerCase())])];
  const hits = new Map<number, ExternalSearchHit>();
  const ftsQuery = terms.map((term) => '"' + term.replaceAll('"', '""') + '"').join(' OR ');
  for (const hit of matchExternalSearchHits([kind], ftsQuery)) hits.set(hit.row_id, hit);
  const clauses = terms.map(() => `instr(source_search_lower(external_search.title || ' ' || external_search.path
    || ' ' || external_search.heading || ' ' || external_search.content), ?) > 0`);
  for (const hit of scanExternalSearchHits([kind], clauses.join(' OR '), terms, 900)) {
    if (!hits.has(hit.row_id)) hits.set(hit.row_id, hit);
  }
  return [...hits.values()];
}
