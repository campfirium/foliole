import { useEffect, useMemo, useState } from 'react';

import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { useLocalization } from '../../shared/localization/LocalizationProvider';
import { resolveNodeDisplayTitle } from '../../shared/localization/systemEntryNames';
import {
  hasWorkspaceSearchRuntimeRepository
} from '../../shared/platform/appRuntimeCommandRepository';

import { useRuntimeSearchSnapshot } from './useRuntimeSearchSnapshot';
import {
  buildWorkspaceSearchResults,
  type WorkspaceSearchResult
} from './workspaceSearch';

interface SearchSourceProps {
  isOpen: boolean;
  nodeOrder: string[];
  nodesById: WorkspaceListNodesById;
  trashedNodeIds: string[];
}

const SEARCH_QUERY_DEBOUNCE_MS = 400;

function useSearchExecutionQuery(isOpen: boolean, query: string, isComposing: boolean) {
  const [executionQuery, setExecutionQuery] = useState('');
  const trimmedQuery = query.trim();
  useEffect(() => {
    if (!isOpen || !trimmedQuery) {
      setExecutionQuery('');
      return;
    }
    if (isComposing) return;

    const timer = window.setTimeout(() => {
      setExecutionQuery(query);
    }, SEARCH_QUERY_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [isComposing, isOpen, query, trimmedQuery]);
  return executionQuery;
}

function applySelectedAliasMatch(result: WorkspaceSearchResult, spelling: string | null) {
  const match = spelling ? result.aliasMatches?.find((item) => item.spelling === spelling) : null;
  return match ? { ...result, ...match } : result;
}

export function useSearchResults(props: SearchSourceProps, query: string, isComposing = false) {
  const { locale } = useLocalization();
  const hasRuntime = hasWorkspaceSearchRuntimeRepository();
  const executionQuery = useSearchExecutionQuery(props.isOpen, query, isComposing);
  const hasPendingQuery = query.trim() !== executionQuery.trim();
  const localResults = useMemo(
    () =>
      hasRuntime
        ? []
        : buildWorkspaceSearchResults(props.nodeOrder, props.nodesById, props.trashedNodeIds, executionQuery),
    [executionQuery, hasRuntime, props.nodeOrder, props.nodesById, props.trashedNodeIds]
  );
  const runtime = useRuntimeSearchSnapshot(props.isOpen, hasRuntime, executionQuery);
  const results = useMemo(
    () =>
      hasPendingQuery
        ? []
        : (hasRuntime ? runtime.results : localResults).map((result) => {
          const selected = applySelectedAliasMatch(result, runtime.selectedSpelling);
          return selected.kind === 'node' ? { ...selected, title: resolveNodeDisplayTitle(locale, selected.id, selected.title) } : selected;
        }),
    [hasPendingQuery, hasRuntime, localResults, locale, runtime.results, runtime.selectedSpelling]
  );
  return {
    aliasSpellings: hasPendingQuery ? [] : runtime.aliasSpellings,
    error: !hasPendingQuery && hasRuntime ? runtime.error : false,
    loading: Boolean(query.trim()) && (hasPendingQuery || runtime.loading),
    hasMore: hasPendingQuery ? false : runtime.hasMore,
    loadMore: runtime.loadMore,
    results,
    selectedSpelling: runtime.selectedSpelling,
    selectSpelling: runtime.selectSpelling
  };
}

export function useOrderedSearchResults(
  results: WorkspaceSearchResult[],
  nodesById: WorkspaceListNodesById,
  prioritizeOriginal = false
) {
  return useMemo(() => {
    const externalResults: WorkspaceSearchResult[] = [];
    const openedResults: WorkspaceSearchResult[] = [];
    const removedResults: WorkspaceSearchResult[] = [];
    const feedResults: WorkspaceSearchResult[] = [];
    const regularResults: WorkspaceSearchResult[] = [];
    const anchoredResults: WorkspaceSearchResult[] = [];
    results.forEach((result) => {
      if (result.kind === 'external' && result.externalMatch?.sourceKind === 'opened') openedResults.push(result);
      else if (result.kind === 'external') externalResults.push(result);
      else if (result.kind === 'removed') removedResults.push(result);
      else if (result.kind === 'feed') feedResults.push(result);
      else if (nodesById[result.id]?.anchorLink?.kind) anchoredResults.push(result);
      else regularResults.push(result);
    });
    const ordered = [...regularResults, ...anchoredResults, ...removedResults, ...feedResults, ...openedResults, ...externalResults];
    const ranked = prioritizeOriginal
      ? ordered.sort((left, right) => Number(Boolean(right.matchedOriginal)) - Number(Boolean(left.matchedOriginal)))
      : ordered;
    return ranked.sort((left, right) => Number(Boolean(left.isTrashed)) - Number(Boolean(right.isTrashed)));
  }, [nodesById, prioritizeOriginal, results]);
}
