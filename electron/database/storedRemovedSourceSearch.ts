import { buildFtsSearchQueryPlan, matchesFtsSearchFields } from '../../lib/core/database/ftsSearchQuery.js';
import type { WorkspaceRemovedSearchEntry } from '../../lib/core/database/workspaceRemovedSearchEntry.js';
import { buildExcerpt } from '../../lib/core/database/workspaceSearchResultBuilders.js';
import type { WorkspaceSearchResult } from '../../lib/core/database/workspaceSearchResults.js';

import { hasExternalSearchTables, searchAnyTermExternalHits } from './externalSearchHits.js';

export function searchRemovedSources(query: string, groups: string[][]): WorkspaceSearchResult[] {
  const plan = buildFtsSearchQueryPlan(query, groups);
  if (!plan.normalizedQuery || !hasExternalSearchTables()) return [];
  return searchAnyTermExternalHits('removed', plan)
    .filter((hit) => matchesFtsSearchFields([hit.title, hit.path, hit.content], plan))
    .map((hit) => {
      const metadata = JSON.parse(hit.metadata ?? '{}') as WorkspaceRemovedSearchEntry & { deletedAt: string };
      const entry = { ...metadata, content: hit.content, hasSourceUpdate: Boolean(metadata.hasSourceUpdate),
        id: hit.source_key, title: hit.title };
      return { id: hit.source_key, kind: 'removed', title: hit.title,
        excerpt: buildExcerpt(hit.content, plan.normalizedQuery), updatedAt: metadata.deletedAt,
        removedMatch: { entry, query: plan.normalizedQuery }, externalMatch: null, nodeMatch: null, pdfMatch: null };
    });
}
