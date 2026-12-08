import { existsSync } from 'node:fs';

import { buildFtsSearchQueryPlan, matchesFtsSearchFields } from '../../lib/core/database/ftsSearchQuery.js';
import { buildExcerpt } from '../../lib/core/database/workspaceSearchResultBuilders.js';
import type { WorkspaceSearchResult } from '../../lib/core/database/workspaceSearchResults.js';
import { searchFeedItemCandidates } from '../../lib/core/feed/feedStore.js';

import { isFeedPreviewEnabled, openFeedDatabase, resolveFeedSidecarPath } from './feedRuntime.js';

const FEED_SEARCH_RESULT_LIMIT = 30;

/**
 * Feed posts for the global search. Posts saved as a live Topic are left to the Topic's own
 * hit; ignored posts are left out. Queries with operators or search aliases are not matched
 * against posts yet, since the candidate narrowing needs one plain term.
 */
export function searchFeedItems(query: string, groups: string[][]): WorkspaceSearchResult[] {
  if (!isFeedPreviewEnabled() || !existsSync(resolveFeedSidecarPath())) return [];
  const plan = buildFtsSearchQueryPlan(query, groups);
  if (!plan.normalizedQuery || plan.advancedQuery || plan.expandedExpression) return [];
  const term = [...plan.queryTokens].sort((left, right) => right.length - left.length)[0] ?? plan.normalizedQuery;
  return searchFeedItemCandidates(openFeedDatabase(), term)
    .filter((item) => matchesFtsSearchFields([item.title, item.content], plan))
    .slice(0, FEED_SEARCH_RESULT_LIMIT)
    .map((item) => ({
      excerpt: buildExcerpt(item.content, plan.normalizedQuery),
      externalMatch: null,
      feedMatch: { itemId: item.id, query: plan.normalizedQuery, siteName: item.siteName, sourceId: item.sourceId },
      id: item.id,
      kind: 'feed',
      nodeMatch: null,
      pdfMatch: null,
      title: item.title,
      updatedAt: item.publishedAt ?? item.fetchedAt
    }));
}
