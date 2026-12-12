import type { CompanionFeedSearchResult } from '../shared/platform/companion/runtime/companionFeed';
import type { CompanionExternalDocumentSearchResult } from '../shared/platform/companionExternalDocuments';
import type { CompanionTopicSearchResult } from '../shared/platform/companionFullTextSearch';
import type { CompanionPdfPageTextSearchResult } from '../shared/platform/companionSyncObjects';

import { CompanionSearchContent } from './CompanionSearchContent';
import { CompanionSearchExternalArticle } from './CompanionSearchExternalArticle';
import { CompanionSearchFeedArticle } from './CompanionSearchFeedArticle';
import type { CompanionSearchMatch } from './companionSearchMatch';
import { CompanionSearchPdfDocument } from './CompanionSearchPdfDocument';
import { CompanionShellReadableArticle } from './CompanionShellReadableArticle';
import { resolveCompanionWorkspaceSyncEndpoint } from './companionWorkspaceSyncEndpoint';
import type { useCompanionArticleSurface } from './useCompanionArticleSurface';
import type { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

type Surface = ReturnType<typeof useCompanionArticleSurface>;
type WorkspaceSync = ReturnType<typeof useCompanionWorkspaceSync>;

export type CompanionShellSearchRouteProps = {
  isSearchArticleOpen: boolean;
  onExitSearchArticle(): void;
  onExitSearchExternalDocument(): void;
  onExitSearchFeedItem(): void;
  onExitSearchPdf(): void;
  onOpenSearchExternalDocument(document: CompanionExternalDocumentSearchResult, query: string): void;
  onOpenSearchFeedItem(result: CompanionFeedSearchResult): void;
  onOpenSearchPdf(result: CompanionPdfPageTextSearchResult): void;
  onOpenSearchTopic(result: CompanionTopicSearchResult, query: string): void;
  searchExternalDocument: Pick<CompanionExternalDocumentSearchResult, 'document_id'> | null;
  searchFocusToken?: number | undefined;
  searchMatch?: CompanionSearchMatch | null | undefined;
  searchFeedItemId: string | null;
  searchPdfResult: Pick<CompanionPdfPageTextSearchResult, 'attachment_id' | 'page'> | null;
};

export function renderCompanionShellSearchSurface(props: {
  focusToken?: number | undefined;
  readerOnly?: boolean;
  externalDocument: Pick<CompanionExternalDocumentSearchResult, 'document_id'> | null;
  searchMatch?: CompanionSearchMatch | null | undefined;
  pdfResult: Pick<CompanionPdfPageTextSearchResult, 'attachment_id' | 'page'> | null;
  feedItemId: string | null;
  isTopicOpen: boolean;
  onExitExternalDocument(): void;
  onExitPdf(): void;
  onExitFeedItem(): void;
  onExitTopic(): void;
  onOpenExternalDocument(document: CompanionExternalDocumentSearchResult, query: string): void;
  onOpenPdf(result: CompanionPdfPageTextSearchResult): void;
  onOpenFeedItem(result: CompanionFeedSearchResult): void;
  onOpenTopic(result: CompanionTopicSearchResult, query: string): void;
  /** A post just saved from its reader hands over to its library Topic. */
  onOpenFeedTopic(nodeId: string): void;
  onSelectBreadcrumbNode?: Surface['handleSelectBrowseNode'] | undefined;
  surface: Surface;
  workspaceSync: WorkspaceSync;
}) {
  const isSearchSurfaceOpen = Boolean(props.externalDocument || props.pdfResult || props.feedItemId) || props.isTopicOpen || props.surface.activeAction === 'search';
  if (!isSearchSurfaceOpen) return null;
  return (
    <>
      {!props.readerOnly ? <CompanionSearchContent
        focusToken={props.focusToken}
        onOpenExternalDocument={props.onOpenExternalDocument}
        onOpenPdf={props.onOpenPdf}
        onOpenFeedItem={props.onOpenFeedItem}
        onOpenTopic={props.onOpenTopic}
      /> : null}
      {props.externalDocument ? (
        <CompanionSearchExternalArticle searchMatch={props.searchMatch} document={props.externalDocument} onExit={props.onExitExternalDocument} />
      ) : null}
      {props.pdfResult ? (
        <CompanionSearchPdfDocument
          onExit={props.onExitPdf}
          result={props.pdfResult}
          syncEndpointUrl={resolveCompanionWorkspaceSyncEndpoint(props.workspaceSync.state)}
        />
      ) : null}
      {props.feedItemId ? (
        <CompanionSearchFeedArticle itemId={props.feedItemId} onExit={props.onExitFeedItem}
          onOpenTopic={props.onOpenFeedTopic} workspaceSync={props.workspaceSync} />
      ) : null}
      {props.isTopicOpen ? (
        <CompanionShellReadableArticle searchMatch={props.searchMatch} onExit={props.onExitTopic} onSelectBreadcrumbNode={props.onSelectBreadcrumbNode}
          surface={props.surface} workspaceSync={props.workspaceSync} />
      ) : null}
    </>
  );
}
