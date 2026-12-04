import { buildNodeBreadcrumbs } from '../../features/nodes/model/nodeBreadcrumbs';
import type { WorkspaceListNode } from '../../features/nodes/model/workspaceListNode';
import { getStoredAppLocale, type AppLocale } from '../../shared/localization/appLanguage';
import { translate } from '../../shared/localization/translations';

export interface WorkspaceNodeSearchResult {
  id: string;
  keywords: string[];
  path: string;
  title: string;
}

interface NodeSearchIndexEntry extends WorkspaceNodeSearchResult {
  index: number;
  searchPath: string;
  searchTitle: string;
}

const MAX_RESULTS = 40;

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function untitledLabel(locale: AppLocale) {
  return translate(locale, 'desktop.search.context.untitled');
}

function buildNodePathLabel(
  node: WorkspaceListNode,
  nodesById: Record<string, WorkspaceListNode | undefined>,
  showTopLevelLabel: boolean,
  locale: AppLocale
) {
  const breadcrumbItems = buildNodeBreadcrumbs(node.parentNodeId, nodesById);
  if (!breadcrumbItems.length) {
    return showTopLevelLabel ? translate(locale, 'desktop.search.context.topLevel') : '';
  }
  return breadcrumbItems.map((item) => item.title.trim() || untitledLabel(locale)).join(' / ');
}

function buildNodeKeywords(node: WorkspaceListNode) {
  return node.specialKind === 'inbox' ? ['inbox'] : [];
}

function resolveQueryScore(entry: NodeSearchIndexEntry, query: string, recentIndex: number) {
  let score = recentIndex >= 0 ? 1000 - recentIndex : 0;
  score += Math.max(0, 80 - entry.index);

  if (!query) {
    return score + 100;
  }
  if (entry.searchTitle === query) {
    score += 500;
  } else if (entry.searchTitle.startsWith(query)) {
    score += 380;
  } else if (entry.searchTitle.includes(query)) {
    score += 260;
  } else if (entry.searchPath.includes(query)) {
    score += 120;
  }

  for (const keyword of entry.keywords) {
    const lowered = keyword.toLowerCase();
    if (lowered === query) {
      score += 420;
      continue;
    }
    if (lowered.startsWith(query)) {
      score += 360;
      continue;
    }
    if (lowered.includes(query)) {
      score += 280;
    }
  }

  return score;
}

/** Everything about a node that does not depend on the query, so typing only has to score. */
export function buildNodeSearchIndex(
  nodeOrder: string[],
  nodesById: Record<string, WorkspaceListNode | undefined>,
  trashedNodeIds: string[],
  { locale = getStoredAppLocale(), showTopLevelLabel = true } = {}
): NodeSearchIndexEntry[] {
  const trashedNodeSet = new Set(trashedNodeIds);

  return nodeOrder.flatMap((nodeId, index) => {
    if (trashedNodeSet.has(nodeId)) {
      return [];
    }
    const node = nodesById[nodeId];
    if (!node) {
      return [];
    }
    const title = normalizeWhitespace(node.title) || untitledLabel(locale);
    const path = buildNodePathLabel(node, nodesById, showTopLevelLabel, locale);
    const keywords = buildNodeKeywords(node);
    return [{ id: node.id, index, keywords, path, searchPath: path.toLowerCase(), searchTitle: title.toLowerCase(), title }];
  });
}

export function rankNodeSearchIndex(
  entries: NodeSearchIndexEntry[],
  recentNodeIds: string[],
  query: string,
  limit = MAX_RESULTS
): WorkspaceNodeSearchResult[] {
  const normalizedQuery = query.trim().toLowerCase();
  const recentIndexById = new Map(recentNodeIds.map((nodeId, index) => [nodeId, index]));

  return entries
    .flatMap((entry) => {
      const score = resolveQueryScore(entry, normalizedQuery, recentIndexById.get(entry.id) ?? -1);
      return normalizedQuery && score < 200 ? [] : [{ entry, score }];
    })
    .sort((left, right) => right.score - left.score || left.entry.title.localeCompare(right.entry.title))
    .slice(0, limit)
    .map(({ entry: { id, keywords, path, title } }) => ({ id, keywords, path, title }));
}

export function buildNodeSearchResults(
  nodeOrder: string[],
  nodesById: Record<string, WorkspaceListNode | undefined>,
  recentNodeIds: string[],
  trashedNodeIds: string[],
  query: string,
  { limit = MAX_RESULTS, showTopLevelLabel = true } = {}
): WorkspaceNodeSearchResult[] {
  const entries = buildNodeSearchIndex(nodeOrder, nodesById, trashedNodeIds, { showTopLevelLabel });
  return rankNodeSearchIndex(entries, recentNodeIds, query, limit);
}
