import { useCallback, useEffect, useState } from 'react';

import type { CompanionFeedSearchResult } from '../shared/platform/companion/runtime/companionFeed';
import type { CompanionExternalDocumentSearchResult } from '../shared/platform/companionExternalDocuments';
import type { CompanionTopicSearchResult } from '../shared/platform/companionFullTextSearch';
import type { CompanionPdfPageTextSearchResult } from '../shared/platform/companionSyncObjects';

import { useCompanionNavigationField } from './CompanionNavigationProvider';
import type { CompanionSearchMatch } from './companionSearchMatch';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';

export function useCompanionSearchNavigation(surface: ReturnType<typeof useCompanionArticleSurface>) {
  const [searchMatch, setSearchMatch] = useState<CompanionSearchMatch | null>(null);
  const followingBacklink = Boolean(surface.returnFromBacklink);
  useEffect(() => {
    // Reopening the search topic from a backlink resumes reading at its saved position.
    if (followingBacklink) setSearchMatch(null);
  }, [followingBacklink]);
  const [topicNodeId, setTopicNodeId] = useCompanionNavigationField('searchTopicNodeId', null);
  const [feedItemId, setFeedItemId] = useCompanionNavigationField('searchFeedItemId', null);
  const { externalDocument, setExternalDocument, pdfResult, setPdfResult } = useSearchDocumentResume();
  const clearLocalResult = useCallback(() => {
    setExternalDocument(null);
    setPdfResult(null);
    setFeedItemId(null);
  }, [setExternalDocument, setFeedItemId, setPdfResult]);
  const openTopic = useCallback((result: CompanionTopicSearchResult, query: string) => {
    const nodeId = result.nodeId;
    setSearchMatch({ matchStart: result.matchStart, query });
    clearLocalResult();
    setTopicNodeId(nodeId);
    surface.handleSelectBrowseNode(nodeId);
  }, [clearLocalResult, surface]);
  const openExternalDocument = useCallback((document: CompanionExternalDocumentSearchResult, query: string) => {
    setSearchMatch({ matchStart: document.match_start, query });
    setTopicNodeId(null);
    setPdfResult(null);
    setFeedItemId(null);
    setExternalDocument(document);
  }, [setExternalDocument, setFeedItemId, setPdfResult, setTopicNodeId]);
  const openPdf = useCallback((result: CompanionPdfPageTextSearchResult) => {
    setTopicNodeId(null);
    setExternalDocument(null);
    setFeedItemId(null);
    setPdfResult(result);
  }, [setExternalDocument, setFeedItemId, setPdfResult, setTopicNodeId]);
  const openFeedItem = useCallback((result: Pick<CompanionFeedSearchResult, 'itemId'>) => {
    setTopicNodeId(null);
    setExternalDocument(null);
    setPdfResult(null);
    setFeedItemId(result.itemId);
  }, [setExternalDocument, setFeedItemId, setPdfResult, setTopicNodeId]);
  const exitTopic = useCallback(() => { setTopicNodeId(null); surface.handleExitSearchArticle(); }, [surface]);
  const isTopicOpen = Boolean(topicNodeId && surface.selectedBrowseNodeId === topicNodeId);
  return {
    exitExternalDocument: () => setExternalDocument(null),
    exitFeedItem: () => setFeedItemId(null),
    exitPdf: () => setPdfResult(null),
    feedItemId,
    exitTopic,
    externalDocument,
    isTopicOpen,
    openExternalDocument,
    openFeedItem,
    openPdf,
    openTopic,
    pdfResult,
    searchMatch
  };
}

function useSearchDocumentResume() {
  const [externalId, setExternalId] = useCompanionNavigationField('searchExternalDocumentId', null);
  const [savedPdf, setSavedPdf] = useCompanionNavigationField('searchPdf', null);
  const [, setPdfPositions] = useCompanionNavigationField('pdfPositionById', {});
  const externalDocument = externalId ? { document_id: externalId } : null;
  const setExternalDocument = useCallback((document: Pick<CompanionExternalDocumentSearchResult, 'document_id'> | null) => {
    setExternalId(document?.document_id ?? null);
  }, [setExternalId]);
  const pdfResult = savedPdf;
  const setPdfResult = useCallback((value: Pick<CompanionPdfPageTextSearchResult, 'attachment_id' | 'page'> | null) => {
    if (value) setPdfPositions(current => {
      const next = { ...current };
      delete next[value.attachment_id];
      return next;
    });
    setSavedPdf(value ? { attachment_id: value.attachment_id, page: value.page } : null);
  }, [setSavedPdf, setPdfPositions]);
  return { externalDocument, setExternalDocument, pdfResult, setPdfResult };
}
