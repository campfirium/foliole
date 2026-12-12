import {
  FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY,
  normalizeFullTextSearchIndexStrategy,
  type FullTextSearchIndexStrategy
} from '../../../lib/core/database/fullTextSearchIndexStrategy';
import { projectMarkdownExcerptText } from '../../features/nodes/model/nodeListLabelProjection';

import type { CompanionFeedSearchResult } from './companion/runtime/companionFeed';
import {
  loadCompanionSearchPage, type CompanionSearchCursors, type CompanionSearchPageRequest
} from './companion/runtime/companionSearchSnapshot';
import { loadCompanionWorkspaceNode } from './companion/runtime/companionWorkspaceNodeStore';
import { searchIosTopics } from './companion/runtime/iosCompanionActiveDatabaseReads';
import { normalizeExternalDocumentSearchResult, searchCompanionExternalDocuments } from './companionExternalDocuments';
import { searchCompanionPdfPageText } from './companionSyncObjects';
import {
  isNativeCompanionExternalDocumentSearchRuntime,
  isNativeCompanionTopicSearchRuntime
} from './companionWorkspaceRuntimeRepository';
import { getWhitelistedLocalStorageItem } from './storage';

export interface CompanionTopicSearchResult {
  bodyStatus: 'empty' | 'failed' | 'fetching' | 'missing' | 'ready';
  excerpt: string;
  matchStart: number;
  nodeId: string;
  openingText: string | null;
  title: string;
  updatedAt: string;
}

export interface CompanionFullTextSearchResults {
  external: Awaited<ReturnType<typeof searchCompanionExternalDocuments>>;
  /** Posts not saved as a Topic; a saved post is answered by its Topic. Only the first page of the paged search fills them. */
  feed: CompanionFeedSearchResult[];
  pdf: Awaited<ReturnType<typeof searchCompanionPdfPageText>>;
  strategy: FullTextSearchIndexStrategy;
  topics: CompanionTopicSearchResult[];
}

interface NativeTopicSearchResult {
  content_status?: CompanionTopicSearchResult['bodyStatus'];
  excerpt: string;
  id?: string;
  match_start: number;
  node_id?: string;
  opening_text: string | null;
  title: string;
  updated_at: string;
}

export type CompanionSearchOffsets = { external?: number | null; pdf?: number | null; topics?: number | null };

export async function searchCompanionFullText(query: string, limit?: number, offsets: CompanionSearchOffsets = {}): Promise<CompanionFullTextSearchResults> {
  const normalizedQuery = query.trim();
  const strategy = await loadCompanionFullTextSearchStrategyOrDefault();
  if (!normalizedQuery || !isNativeCompanionTopicSearchRuntime()) {
    return { external: [], feed: [], pdf: [], strategy, topics: [] };
  }

  const [topics, pdf, external] = await Promise.all([
    offsets.topics === null ? [] : searchCompanionTopics(normalizedQuery, limit, offsets.topics),
    offsets.pdf === null ? [] : searchCompanionPdfPageText(normalizedQuery, limit, offsets.pdf),
    offsets.external === null ? [] : searchCompanionExternalDocuments(normalizedQuery, limit, offsets.external)
  ]);
  return { external, feed: [], pdf, strategy, topics };
}

export type CompanionFullTextSearchPage = CompanionFullTextSearchResults & { next: CompanionSearchCursors };
export type { CompanionSearchCursors };
const NO_MORE: CompanionSearchCursors = { external: null, pdf: null, topics: null };

export async function searchCompanionFullTextPage(
  query: string, request: CompanionSearchPageRequest, signal?: AbortSignal
): Promise<CompanionFullTextSearchPage> {
  const normalizedQuery = query.trim();
  const strategy = await loadCompanionFullTextSearchStrategyOrDefault();
  if (!normalizedQuery || !isNativeCompanionTopicSearchRuntime()) return { external: [], feed: [], next: NO_MORE, pdf: [], strategy, topics: [] };
  signal?.throwIfAborted();
  const page = await loadCompanionSearchPage(normalizedQuery, request, signal);
  return {
    strategy,
    feed: page.feed,
    next: page.next,
    topics: (page.topics as unknown as NativeTopicSearchResult[]).map(toCompanionTopicSearchResult),
    pdf: page.pdf as unknown as CompanionFullTextSearchResults['pdf'],
    external: page.external.map((row) => normalizeExternalDocumentSearchResult(
      row as unknown as Parameters<typeof normalizeExternalDocumentSearchResult>[0]
    ))
  };
}

export function supportsCompanionExtendedSearch() {
  return isNativeCompanionExternalDocumentSearchRuntime();
}

async function loadCompanionFullTextSearchStrategyOrDefault() {
  try {
    return await loadCompanionFullTextSearchStrategy();
  } catch {
    return normalizeFullTextSearchIndexStrategy(null);
  }
}

export async function loadCompanionFullTextSearchStrategy() {
  return normalizeFullTextSearchIndexStrategy(
    getWhitelistedLocalStorageItem(FULL_TEXT_SEARCH_INDEX_STRATEGY_SETTING_KEY)
  );
}

async function searchCompanionTopics(query: string, limit?: number, offset = 0) {
  const results = await searchIosTopics(query, limit, offset) as NativeTopicSearchResult[];
  return results.map(toCompanionTopicSearchResult);
}

function toCompanionTopicSearchResult(result: NativeTopicSearchResult): CompanionTopicSearchResult {
  const nodeId = result.node_id ?? result.id;
  if (!nodeId) throw new Error('companion_topic_search_identity_missing');
  return {
    bodyStatus: normalizeBodyStatus(result.content_status),
    excerpt: projectMarkdownExcerptText(result.excerpt),
    matchStart: result.match_start,
    nodeId,
    openingText: result.opening_text,
    title: result.title,
    updatedAt: result.updated_at
  };
}

function normalizeBodyStatus(status: NativeTopicSearchResult['content_status']): CompanionTopicSearchResult['bodyStatus'] {
  return status === 'empty' || status === 'failed' || status === 'fetching' || status === 'missing' ? status : 'ready';
}

export async function isCompanionSearchTopicAvailable(nodeId: string) {
  if (!isNativeCompanionTopicSearchRuntime()) return false;
  const node = await loadCompanionWorkspaceNode(nodeId);
  return Boolean(node && !node.deletedAt);
}
