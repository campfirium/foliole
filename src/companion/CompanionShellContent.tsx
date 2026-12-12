import type { ReactNode } from 'react';


import {
  DEFAULT_FOLDER_LIST_SORT_DIRECTION,
  DEFAULT_FOLDER_LIST_SORT_KEY,
  type FolderListSortDirection,
  type FolderListSortKey
} from '../features/nodes/model/folderListOrdering';
import { useCompanionNavPreferences } from '../shared/platform/companion/settings/companionNavPreferencesStore';
import { resolveCompanionFolderViewByNodeId } from '../shared/platform/companionBrowseLists';

import { CompanionDirectoryContent, type CompanionDirectorySelection } from './CompanionDirectoryContent';
import { INBOX_NODE_ID } from './CompanionDirectoryModel';
import * as DirectoryArticle from './CompanionDirectoryReadableArticleModel';
import { CompanionDiveFlowChoice } from './CompanionDiveFlowChoice';
import { CompanionFeedTabContent } from './CompanionFeedContent';
import { CompanionFolderArticleList } from './CompanionFolderArticleList';
import { CompanionInlineSearchTrigger } from './CompanionInlineSearchTrigger';
import { ReadableArticleOrFallback } from './CompanionReadableArticleFallback';
import { resolveCompanionReadingNeighbors } from './companionReadingNeighbors';
import { RecentArticleList } from './CompanionRecentArticleList';
import { CompanionReviewFallback } from './CompanionReviewFallback';
import { renderCompanionSettingsContent } from './CompanionSettingsShellContent';
import {
  CompanionShellReadableArticle,
  continueCompanionAttachmentResourceSync
} from './CompanionShellReadableArticle';
import { renderCompanionShellSearchSurface, type CompanionShellSearchRouteProps } from './CompanionShellSearchSurface';
import { resolveCompanionDiveStarter } from './companionStartDive';
import { CompanionWorkspaceSyncLoading } from './CompanionWorkspaceSyncLoading';
import { useCompanionArticleSurface } from './useCompanionArticleSurface';
import type { CompanionSettingsPage } from './useCompanionSyncSettingsPage';
import { useCompanionWorkspaceSync } from './useCompanionWorkspaceSync';

type Surface = ReturnType<typeof useCompanionArticleSurface>;
type WorkspaceSync = ReturnType<typeof useCompanionWorkspaceSync>;
type ReviewBreadcrumbItem = { id: string; label: string; targetNodeId: string; title: string };
export type CompanionShellContentProps = CompanionShellSearchRouteProps & {
  directorySelection: CompanionDirectorySelection;
  browseSortDirection?: FolderListSortDirection;
  browseSortKey?: FolderListSortKey;
  hasSnapshot: boolean;
  isBrowseDirectoryOpen: boolean;
  onBackToSettingsList: () => void;
  onBackDirectorySelection: () => void;
  onChangeBrowseSortDirection?: (sortDirection: FolderListSortDirection) => void;
  onChangeBrowseSortKey?: (sortKey: FolderListSortKey) => void;
  onChangeDirectorySelection: (selection: CompanionDirectorySelection) => void;
  onOpenInlineSearch?: ((origin: 'directory' | 'browse') => void) | undefined;
  onOpenSyncSettingsPage: (page: CompanionSettingsPage) => void;
  onOpenSyncSettings: () => void;
  onResetDirectorySelection: () => void;
  onSelectReviewBreadcrumbItem: (id: string) => void;
  reviewBreadcrumbItems: ReviewBreadcrumbItem[];
  settingsPage: CompanionSettingsPage;
  surface: Surface;
  workspaceError: string | null;
  workspaceSync: WorkspaceSync;
};

function handleExitReadableArticle(surface: Surface) {
  surface.handleExitBrowseArticle();
}

export function selectCompanionBreadcrumbNode(props: Pick<CompanionShellContentProps, 'browseSortDirection' | 'browseSortKey' | 'isBrowseDirectoryOpen' | 'onChangeDirectorySelection' | 'surface' | 'workspaceSync'>, nodeId: string, anchor?: Parameters<Surface['handleSelectBrowseNode']>[1]) {
  if (anchor) props.surface.handleSelectBrowseNode(nodeId, anchor);
  else props.surface.handleSelectBrowseNode(nodeId);
  if (!props.isBrowseDirectoryOpen) return;
  const snapshot = props.workspaceSync.state.workspace_snapshot;
  const isContainer = snapshot?.nodesById[nodeId]?.kind === 'folder' || Boolean(resolveCompanionFolderViewByNodeId(snapshot, nodeId,
    props.browseSortKey ?? DEFAULT_FOLDER_LIST_SORT_KEY, props.browseSortDirection ?? DEFAULT_FOLDER_LIST_SORT_DIRECTION));
  if (isContainer) props.onChangeDirectorySelection({ kind: 'internal', nodeId });
}

function RecentBrowseContent(props: {
  onOpenSearch?: (() => void) | undefined;
  onSelectBreadcrumbNode: Surface['handleSelectBrowseNode'];
  surface: Surface;
  workspaceSync: WorkspaceSync;
  navigation: ReturnType<typeof readingNavigation>;
}) {
  const { showBrowseSearchBar } = useCompanionNavPreferences();
  if (props.surface.browsedFolder) {
    return (
      <>
        <CompanionFolderArticleList
          snapshot={props.workspaceSync.state.workspace_snapshot}
          items={props.surface.browsedFolder.items}
          nodeId={props.surface.browsedFolder.nodeId}
          onSelectNode={props.surface.handleSelectBrowseNode}
        />
      </>
    );
  }
  if (props.surface.selectedBrowseNodeId) {
    return (
      <CompanionShellReadableArticle
        navigation={props.navigation}
        onExit={() => handleExitReadableArticle(props.surface)}
        onSelectBreadcrumbNode={props.onSelectBreadcrumbNode}
        surface={props.surface}
        workspaceSync={props.workspaceSync}
      />
    );
  }
  const searchHeader = showBrowseSearchBar && props.onOpenSearch
    ? <CompanionInlineSearchTrigger onOpen={props.onOpenSearch} testId="companion-browse-search-trigger" /> : undefined;
  return (
    <>
      <RecentArticleList
        currentArticleId={props.surface.readableArticle?.nodeId ?? null}
        header={searchHeader}
        onSelectArticle={props.surface.handleSelectRecentArticle}
        recentArticles={props.surface.recentArticles}
        snapshot={props.workspaceSync.state.workspace_snapshot}
      />
    </>
  );
}

function readingNavigation(props: CompanionShellContentProps) {
  const targets = resolveCompanionReadingNeighbors({ ...props,
    snapshot: props.workspaceSync.state.workspace_snapshot,
    sort: { sortKey: props.browseSortKey ?? DEFAULT_FOLDER_LIST_SORT_KEY,
      sortDirection: props.browseSortDirection ?? DEFAULT_FOLDER_LIST_SORT_DIRECTION }
  });
  if (!targets.enabled) return undefined;
  const { previous, next } = targets;
  return { key: targets.key,
    previous: previous ? () => props.surface.handleSelectBrowseNode(previous) : undefined,
    next: next ? () => props.surface.handleSelectBrowseNode(next) : undefined
  };
}

function renderRecentContent(props: CompanionShellContentProps) {
  const navigation = props.surface.selectedBrowseNodeId && !props.surface.browsedFolder
    ? readingNavigation(props) : undefined;
  if (props.isBrowseDirectoryOpen) {
    if (
      (props.directorySelection.kind === 'internal' ||
        props.directorySelection.kind === 'trash' ||
        props.directorySelection.kind === 'trashFolder' ||
        props.directorySelection.kind === 'virtual') &&
      DirectoryArticle.canRenderCompanionDirectoryArticle(props)
    ) {
      return (
        <CompanionShellReadableArticle
          onExit={DirectoryArticle.resolveCompanionDirectoryArticleExit(props)}
          onSelectBreadcrumbNode={(nodeId, anchor) => selectCompanionBreadcrumbNode(props, nodeId, anchor)}
          navigation={navigation}
          surface={props.surface}
          workspaceSync={props.workspaceSync}
        />
      );
    }
    return (
      <CompanionDirectoryContent
        articleOnly={props.directorySelection.kind === 'externalDocument'}
        onChangeSelection={props.onChangeDirectorySelection}
        onExitArticle={(selection) => {
          props.surface.handleExitDirectoryArticle();
          props.onChangeDirectorySelection(selection);
        }}
        onOpenSearch={props.onOpenInlineSearch ? () => props.onOpenInlineSearch!('directory') : undefined}
        onSelectNode={props.surface.handleSelectBrowseNode}
        onStartDive={resolveCompanionDiveStarter(props.workspaceSync.state.workspace_snapshot, props.surface.openDiveFlow)}
        selection={props.directorySelection}
        snapshot={props.workspaceSync.state.workspace_snapshot}
        workspaceSync={props.workspaceSync}
        sortDirection={props.browseSortDirection ?? DEFAULT_FOLDER_LIST_SORT_DIRECTION}
        sortKey={props.browseSortKey ?? DEFAULT_FOLDER_LIST_SORT_KEY}
      />
    );
  }
  return <RecentBrowseContent navigation={navigation}
    onOpenSearch={props.onOpenInlineSearch ? () => props.onOpenInlineSearch!('browse') : undefined}
    onSelectBreadcrumbNode={(nodeId, anchor) => selectCompanionBreadcrumbNode(props, nodeId, anchor)}
    surface={props.surface} workspaceSync={props.workspaceSync} />;
}

/** Opens a post's library Topic in its own folder of the directory. */
function openFeedTopic(props: CompanionShellContentProps, nodeId: string) {
  props.onChangeDirectorySelection({
    kind: 'internal',
    nodeId: props.workspaceSync.state.workspace_snapshot?.nodesById[nodeId]?.parentNodeId ?? INBOX_NODE_ID
  });
  props.surface.handleSelectBrowseNode(nodeId);
}

function renderFeedTabContent(props: CompanionShellContentProps) {
  return <CompanionFeedTabContent onOpenTopic={(nodeId) => openFeedTopic(props, nodeId)} workspaceSync={props.workspaceSync} />;
}

function renderContent(props: CompanionShellContentProps) {
  if (!props.workspaceSync.isWorkspaceSyncStateReady) {
    return <CompanionWorkspaceSyncLoading />;
  }
  const searchSurface = renderCompanionShellSearchSurface({
    focusToken: props.searchFocusToken,
    readerOnly: Boolean(props.searchExternalDocument || props.searchPdfResult || props.searchFeedItemId || props.isSearchArticleOpen),
    externalDocument: props.searchExternalDocument,
    pdfResult: props.searchPdfResult,
    feedItemId: props.searchFeedItemId,
    searchMatch: props.searchMatch,
    isTopicOpen: props.isSearchArticleOpen,
    onExitExternalDocument: props.onExitSearchExternalDocument,
    onExitPdf: props.onExitSearchPdf,
    onExitFeedItem: props.onExitSearchFeedItem,
    onExitTopic: props.onExitSearchArticle,
    onOpenExternalDocument: props.onOpenSearchExternalDocument,
    onOpenPdf: props.onOpenSearchPdf,
    onOpenFeedItem: props.onOpenSearchFeedItem,
    onOpenFeedTopic: (nodeId) => { props.onExitSearchFeedItem(); openFeedTopic(props, nodeId); },
    onOpenTopic: props.onOpenSearchTopic,
    onSelectBreadcrumbNode: (nodeId, anchor) => selectCompanionBreadcrumbNode(props, nodeId, anchor),
    surface: props.surface,
    workspaceSync: props.workspaceSync
  });
  if (searchSurface) return searchSurface;
  if (props.surface.activeAction === 'more') return renderCompanionSettingsContent(props);
  if (props.surface.activeAction === 'feed') return renderFeedTabContent(props);
  if (props.surface.activeAction === 'recent' || props.surface.isFlowBrowsing) return renderRecentContent(props);
  if (props.surface.activeAction === 'review') {
    if (props.surface.flowReady === false) return <CompanionWorkspaceSyncLoading />;
    if (props.surface.effectiveReviewSession.currentCard) {
      return <CompanionShellReadableArticle surface={props.surface} workspaceSync={props.workspaceSync}
        onExit={() => props.surface.handleTabAction('recent')} flow />;
    }
    const snapshot = props.workspaceSync.state.workspace_snapshot;
    if (snapshot && props.surface.diveFlow?.stop) {
      return <CompanionDiveFlowChoice dive={props.surface.diveFlow} snapshot={snapshot} surface={props.surface} />;
    }
    return <CompanionReviewFallback mode={props.surface.flowSessionMode} error={props.surface.flowError ?? props.workspaceError} hasSnapshot={props.hasSnapshot}
      hasTopics={props.surface.flowHasTopics}
      summary={props.surface.flowSummary}
      onExit={() => props.surface.handleTabAction('recent')} />;
  }

  return (
    <ReadableArticleOrFallback
      error={props.workspaceError}
      hasSnapshot={props.hasSnapshot}
      onAttachmentResourceSynced={() => continueCompanionAttachmentResourceSync(props.workspaceSync)}
      surface={props.surface}
      workspaceSync={props.workspaceSync}
    />
  );
}

export function resolveCompanionShellPage(props: CompanionShellContentProps): {
  key: 'recent' | 'directory' | 'feed' | 'search' | null; reading: boolean; content: ReactNode;
} {
  if (!props.workspaceSync.isWorkspaceSyncStateReady) {
    return { key: null, reading: false, content: <CompanionWorkspaceSyncLoading /> };
  }
  const search = Boolean(props.searchExternalDocument || props.searchPdfResult || props.searchFeedItemId || props.isSearchArticleOpen);
  const browse = props.surface.activeAction === 'recent' || props.surface.isFlowBrowsing;
  const reading = search || (browse && Boolean(props.surface.selectedBrowseNodeId) && !props.surface.browsedFolder
    && (!props.isBrowseDirectoryOpen || DirectoryArticle.canRenderCompanionDirectoryArticle(props)))
    || (browse && props.isBrowseDirectoryOpen && props.directorySelection.kind === 'externalDocument');
  const key = search || props.surface.activeAction === 'search' ? 'search'
    : props.surface.activeAction === 'feed' ? 'feed'
      : browse ? props.isBrowseDirectoryOpen ? 'directory' : 'recent' : null;
  return { key, reading, content: renderContent(props) };
}

export function renderCompanionShellContent(props: CompanionShellContentProps) {
  return renderContent(props);
}
