import { requestFormatCleanup } from '../../features/editor/model/formatCleanupRequests';
import { requestNodeRename } from '../../features/nodes/components/NodeTreeRowRename';
import { copyNodeLink } from '../../features/nodes/nodeLinkCopy';
import type { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import type { CommandPaletteItem } from '../../shared/commands/types';
import type { Translate } from '../../shared/localization/LocalizationProvider';
import { exportCurrentArticleMirror } from '../../shared/platform/articleMirrorExport';
import { selectLocalFileToOpen } from '../../shared/platform/localFileRuntimeRepository';
import { openFolioleReleaseLink } from '../../shared/platform/releaseLinks';
import {
  checkForFolioleUpdates,
  openFolioleLatestRelease
} from '../../shared/platform/updateCheck';
import { toggleMainWindowDevTools } from '../../shared/platform/windowControls';
import { showAppRuntimeNotice } from '../../shared/ui/AppRuntimeNotice';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { requestImmersiveReadingToggle } from '../components/immersiveReadingRequests';
import { skipInStructureView } from '../components/structure-view/structureViewStore';
import type { WorkspaceLayoutProps } from '../components/WorkspaceLayout';

import { createEditorOperationApplyContext } from './appControllerEditorHandlers';
import { createPaletteReviewActions } from './appControllerPaletteReviewActions';
import { createPaletteRuntimeActions } from './appControllerPaletteRuntimeActions';
import { createPublishingPaletteActions } from './appControllerPublishingActions';
import type { useWorkspaceControllerState, useWorkspaceSelectors } from './appControllerState';
import { createPaletteCreationActions } from './appPaletteCreationActions';
import { createPaletteDocumentActions } from './appPaletteDocumentActions';
import { createPaletteDocumentScrollActions } from './appPaletteDocumentScrollActions';
import { createPaletteHistoryActions } from './appPaletteHistoryActions';
import { createPaletteImportActions } from './appPaletteImportActions';
import { createReimportSelectedTopicCommand } from './appPaletteReimportCommand';
import { createSelectionAnnotationPaletteActions } from './appPaletteSelectionActions';
import { createSplitTopicCommand } from './appPaletteSplitTopicCommand';
import { createPaletteSurfaceActions } from './appPaletteSurfaceActions';
import { restartAppWithReadingProgress } from './appRestartPersistence';
import { repairEditorTable } from './editorRepairTableCommand';
import { createSendToEdgeCommand } from './sendToEdgeCommand';
import { clearSettingsRequest } from './settingsOverlayRequest';
import type { useFormalImport } from './useFormalImport';

function createExportCurrentArticleCommand(args: {
  runtime: ReturnType<typeof useWorkspaceControllerState>['runtime'];
  ws: ReturnType<typeof useWorkspaceSelectors>;
}) {
  return async () => {
    if (args.runtime.isViewingTrashNode || !args.ws.activeNodeId) {
      return false;
    }
    const nodeId = args.ws.activeNodeId;
    if (!await args.runtime.flushPendingEditorDraftImmediately()) return false;
    const result = await exportCurrentArticleMirror(nodeId);
    return result?.status === 'saved';
  };
}

function createRestartAppCommand(args: {
  runtime: ReturnType<typeof useWorkspaceControllerState>['runtime'];
}) {
  return () => {
    const latestWorkspaceState = useWorkspaceStore.getState();
    restartAppWithReadingProgress({
      activeNodeId: latestWorkspaceState.activeNodeId,
      editorRef: args.runtime.editorRef,
      getReadingPositionSelection: () =>
        args.runtime.readingPositionRef.current.nodeId === latestWorkspaceState.activeNodeId
          ? args.runtime.readingPositionRef.current.selection
          : null,
      isImmersiveMode: args.runtime.isImmersiveMode,
      isViewingTrashNode: args.runtime.isViewingTrashNode,
      nodeViewById: latestWorkspaceState.nodeViewById,
      setNodeViewState: latestWorkspaceState.setNodeViewState
    });
  };
}

function createPaletteNavigationActions(args: {
  demoOperationTranslate: Translate;
  nav: ReturnType<typeof useWorkspaceControllerState>['nav'];
  runtime: ReturnType<typeof useWorkspaceControllerState>['runtime'];
  ws: ReturnType<typeof useWorkspaceSelectors>;
}) {
  return {
    goBack: args.nav.handleGoBack,
    goForward: args.nav.handleGoForward,
    goToLastChild: args.nav.handleGoToLastChild,
    goParent: args.nav.handleGoParent,
    goToNode: () => undefined,
    moveToNode: () => undefined,
    copyNodeLink: () => void copyNodeLink(args.ws.activeNodeId, args.demoOperationTranslate),
    renameNode: () =>
      requestNodeRename(args.ws.activeNodeId, () => args.runtime.editorRef.current?.focus())
  };
}

function createPaletteReleaseActions() {
  return {
    checkForUpdates: () =>
      checkForFolioleUpdates({ force: true, notify: true }).then(() => undefined),
    openGitHubDiscussions: () => openFolioleReleaseLink('discussions'),
    openGitHubIssues: () => openFolioleReleaseLink('issues'),
    openGitHubRepository: () => openFolioleReleaseLink('repository'),
    openSupportEmail: () => openFolioleReleaseLink('contactEmail'),
    openLatestRelease: openFolioleLatestRelease,
    openYouTubePlaylist: () => openFolioleReleaseLink('youtubePlaylist')
  };
}

function createPaletteStudyActions(args: {
  isStudyMode: boolean;
  study: ReturnType<typeof useWorkspaceControllerState>['study'];
}) {
  return {
    exitStudyMode: args.study.exitStudyMode,
    isReviewMode: args.isStudyMode,
    startStudyMode: args.study.startStudyMode,
    toggleDevReviewStatusBarPersistence: args.study.toggleDevReviewStatusBarPersistence
  };
}

function createPaletteAppearanceActions(args: {
  appearance: ReturnType<typeof useAppearanceSettings>;
}) {
  return {
    onSetPdfReadingMode: args.appearance.setPdfReadingMode,
    onToggleBaseColorMode: args.appearance.toggleBaseColorMode,
    onToggleEditorDisplayMode: args.appearance.toggleEditorDisplayMode
  };
}

async function openLocalFile() {
  const result = await selectLocalFileToOpen();
  if (result.status === 'error') showAppRuntimeNotice(result.message);
}

type PaletteRunnerArgs = {
  appearance: ReturnType<typeof useAppearanceSettings>;
  demoOperationTranslate: Translate;
  externalView: ReturnType<typeof useWorkspaceControllerState>['externalView'];
  formalImport: ReturnType<typeof useFormalImport>;
  isStudyMode: boolean;
  layoutProps: WorkspaceLayoutProps;
  nav: ReturnType<typeof useWorkspaceControllerState>['nav'];
  onOpenHelpSearch: () => void;
  onSendFeedback: () => void;
  paletteItems: CommandPaletteItem[];
  requestDeleteSourceTopic: (nodeId: string) => boolean;
  runtime: ReturnType<typeof useWorkspaceControllerState>['runtime'];
  study: ReturnType<typeof useWorkspaceControllerState>['study'];
  trash: ReturnType<typeof useWorkspaceControllerState>['trash'];
  virtualView: ReturnType<typeof useWorkspaceControllerState>['virtualView'];
  ws: ReturnType<typeof useWorkspaceSelectors>;
};

export function createPaletteRunnerArgs(args: PaletteRunnerArgs) {
  return {
    cleanFormatting: () => requestFormatCleanup('clean'),
    configureCleanFormatting: () => requestFormatCleanup('configure'),
    clearSettingsRequest: () => clearSettingsRequest(args.runtime),
    closeTrashView: args.trash.closeTrashView,
    demoOperationTranslate: args.demoOperationTranslate,
    ...createPaletteCreationActions(args),
    ...createSelectionAnnotationPaletteActions(args),
    ...createPaletteReviewActions(args),
    ...createPaletteHistoryActions({
      flushPendingEditorDraft: args.runtime.flushPendingEditorDraft,
      getEditorOperationContext: () => createEditorOperationApplyContext(args),
      ws: args.ws
    }),
    ...createPaletteStudyActions(args),
    enterPriorityMode: args.layoutProps.document.onEnterPriorityQuickSet,
    sendToEdge: createSendToEdgeCommand(args),
    exportCurrentArticle: createExportCurrentArticleCommand(args),
    ...createPublishingPaletteActions(args),
    ...createPaletteDocumentActions(),
    ...createPaletteDocumentScrollActions(args.runtime.editorRef),
    openSplitTopicDialog: createSplitTopicCommand(args),
    ...createPaletteNavigationActions(args),
    ...createPaletteImportActions(args.formalImport),
    openLocalFile,
    onRestartApp: createRestartAppCommand(args),
    onOpenHelpSearch: args.onOpenHelpSearch,
    onSendFeedback: args.onSendFeedback,
    ...createPaletteSurfaceActions(args),
    ...createPaletteAppearanceActions(args),
    ...createPaletteReleaseActions(),
    ...createPaletteRuntimeActions(args),
    onToggleDevTools: toggleMainWindowDevTools,
    onToggleImmersiveMode: requestImmersiveReadingToggle,
    onToggleBothSidebarVisibility: skipInStructureView(args.layoutProps.layoutChrome.onToggleBothSidebarVisibility),
    onToggleListVisibility: skipInStructureView(args.layoutProps.layoutChrome.onToggleListVisibility),
    onToggleRightSidebarVisibility: skipInStructureView(args.layoutProps.layoutChrome.onToggleRightSidebarVisibility),
    paletteItems: args.paletteItems,
    repairTable: () =>
      repairEditorTable({
        activeNodeId: args.ws.activeNodeId,
        editorRef: args.runtime.editorRef,
        updateNodeContent: args.ws.updateNodeContent
      }),
    reimportSelectedTopic: createReimportSelectedTopicCommand(args)
  };
}
