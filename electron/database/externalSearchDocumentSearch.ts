import { buildFtsSearchQueryPlan, matchesFtsSearchFields } from '../../lib/core/database/ftsSearchQuery.js';
import { normalizeStoredImportLocator } from '../../lib/core/database/storedImportLocatorSchema.js';

import { loadImportedNodeIdsForAddresses } from './externalDocumentImportVisibility.js';
import { toExternalResult } from './externalSearchCacheSupport.js';
import { hasExternalSearchTables } from './externalSearchHits.js';
import { searchLocalExternalRows } from './externalSearchLocalRows.js';
import { loadStoredOriginHits, searchExternalMirrorDocuments } from './externalSearchMirrorSearch.js';
import { createExternalHitResolver } from './externalSearchResolvedHits.js';
import { searchReadwiseExternalDocuments } from './readwiseManagedExternalDocuments.js';

export function searchExternalDocuments(query: string, aliases: string[][] = []) {
  const queryPlan = buildFtsSearchQueryPlan(query, aliases);
  if (!queryPlan.normalizedQuery || !hasExternalSearchTables()) return [];
  const resolve = createExternalHitResolver();
  const matched = searchLocalExternalRows(query, aliases, resolve).filter((row) => !queryPlan.expandedExpression
    || matchesFtsSearchFields([row.file_name, row.relative_path, row.text], queryPlan));
  const imported = loadImportedNodeIdsForAddresses(matched.map((row) => row.absolute_path));
  // A file that already became a topic is found as that topic.
  const localResults = matched
    .filter((row) => !imported.has(normalizeStoredImportLocator(row.absolute_path)))
    .map((row) => toExternalResult(row, queryPlan.highlightQuery, null, queryPlan));
  const stored = loadStoredOriginHits(queryPlan, resolve);
  return [
    ...localResults,
    ...searchExternalMirrorDocuments(queryPlan, stored).map((row) =>
      toExternalResult(row, queryPlan.highlightQuery, null, queryPlan)),
    ...searchReadwiseExternalDocuments(queryPlan, stored)
  ];
}
