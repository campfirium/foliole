import type { CSSProperties } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { AttachmentManagerHost } from '../../features/attachments/manager/AttachmentManagerHost';
import type { NodeAnchorLink } from '../../features/nodes/model/nodeTypes';
import { usePdfTopBars } from '../../features/pdf/components/PdfTopBarsContext';
import { ReviewCalendarDialog } from '../../features/review/components/ReviewCalendarDialog';
import { SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID } from '../../features/settings/model/settingsSearchRowCatalog';
import { useWebPageRepairRequest } from '../../features/webPageRepair/webPageRepairRequest';
import { definedProps } from '../../shared/lib/definedProps';
import { useTranslation } from '../../shared/localization/LocalizationProvider';

import { FeedModeProvider } from './feed/FeedModeContext';
import { FeedWorkspaceLayoutSync } from './feed/FeedWorkspaceLayout';
import { selectImmersiveReadingModeSource } from './immersiveReadingModeSource';
import { ImmersiveShortcutsOverlay } from './ImmersiveShortcutsOverlay';
import { ImportSourceWorkspace } from './ImportSourceWorkspace';
import { isStructureViewOpen, setStructureAideShown } from './structure-view/structureViewStore';
import { useStructureViewController } from './structure-view/useStructureViewController';
import { useImmersiveReadingMode } from './useImmersiveReadingMode';
import { useWorkspaceActivityNotice } from './useWorkspaceActivityNotice';
import { useWorkspaceImportRequests } from './useWorkspaceImportRequests';
import { useWorkspaceShellBridges } from './useWorkspaceShellBridges';
import { WorkspaceActivityNotice } from './WorkspaceActivityNotice';
import { WorkspaceDemoImport } from './WorkspaceDemoImport';
import { WorkspaceLayoutGrid, type WorkspaceLayoutGridSource } from './WorkspaceLayoutGrid';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';
import { WorkspaceMainTitleBar, type WorkspaceTitleBarSource } from './WorkspaceMainTitleBar';
import { PdfWindowChrome, WorkspacePdfTopBars } from './WorkspacePdfTopBars';
import { WorkspacePublishDialogHosts } from './WorkspacePublishDialogHosts';
import {
  loadWorkspaceRightPanelPreference,
  saveWorkspaceRightPanelPreference
} from './workspaceRightPanelPreference';
import { subscribeWorkspaceRightPanelRequests } from './workspaceRightPanelRequests';
import { WorkspaceRuntimeNotice } from './WorkspaceRuntimeNotice';
import { selectWorkspaceSettingsOverlayProps, WorkspaceSettingsOverlay } from './WorkspaceSettingsOverlay';
import type { WorkspaceRightPanelId } from './WorkspaceTopToolbar';

interface WorkspaceSurfaceActionsSource {
  onCloseImportManagement: () => void;
  onOpenTrashView: () => void;
  onSelectNode: (nodeId: string, focusAnchor?: NodeAnchorLink | null) => void;
}

function useWorkspaceSurfaceActions(props: WorkspaceSurfaceActionsSource) {
  const handleOpenTrashView = useCallback(() => {
    props.onCloseImportManagement();
    props.onOpenTrashView();
  }, [props.onCloseImportManagement, props.onOpenTrashView]);
  const handleSelectNode = useCallback((nodeId: string, focusAnchor?: NodeAnchorLink | null) => {
    props.onCloseImportManagement();
    props.onSelectNode(nodeId, focusAnchor);
  }, [props.onCloseImportManagement, props.onSelectNode]);
  return {
    handleOpenTrashView,
    handleSelectNode
  };
}

function buildWorkspaceGridStyle(layoutChrome: WorkspaceLayoutProps['layoutChrome']) {
  const leftUndocked = layoutChrome.isListCollapsed || layoutChrome.compactSidebars?.leftFloating;
  const rightUndocked = layoutChrome.isRightSidebarCollapsed || layoutChrome.compactSidebars?.rightFloating;
  return {
    '--workspace-list-width': `${layoutChrome.listWidth}px`,
    '--workspace-effective-folder-width': layoutChrome.compactSidebars?.tiered
      ? 'min(var(--workspace-folder-column-width), max(calc(var(--workspace-list-width) / 2), calc(var(--workspace-list-width) - 120px)))'
      : 'min(var(--workspace-folder-column-width), var(--workspace-list-width))',
    '--workspace-list-folder-current-width': leftUndocked ? '0px' : 'var(--workspace-effective-folder-width)',
    '--workspace-list-current-width': leftUndocked ? '0px' : `${layoutChrome.listWidth}px`,
    '--workspace-list-splitter-width': leftUndocked ? '0px' : '1px',
    '--workspace-right-sidebar-current-width': rightUndocked ? '0px' : `${layoutChrome.rightSidebarWidth}px`,
    '--workspace-right-sidebar-splitter-width': rightUndocked ? '0px' : '1px',
    '--workspace-right-sidebar-width': `${layoutChrome.rightSidebarWidth}px`
  } as CSSProperties;
}

function renderWorkspaceActivityNotice(controller: ReturnType<typeof useWorkspaceActivityNotice>) {
  if (!controller.notice) {
    return null;
  }
  return (
    <WorkspaceActivityNotice
      message={controller.notice.message}
      offersClipper={controller.notice.offersClipper === true}
      tone={controller.notice.tone}
      {...definedProps({
        onOpen: controller.notice.nodeId ? controller.openImportedTopic : undefined,
        onRepair: controller.notice.repair ? controller.repairImportedPage : undefined
      })}
    />
  );
}

function useWorkspaceImportNoticeController(imports: WorkspaceLayoutProps['imports'], navigation: WorkspaceLayoutProps['navigation']) {
  const handleOpenClipboardImport = useCallback((nodeId: string) => {
    imports.onCloseImportManagement();
    navigation.onSelectNode(nodeId);
  }, [imports.onCloseImportManagement, navigation.onSelectNode]);
  const clipboardImportNotice = useWorkspaceActivityNotice(
    imports.onStartClipboardImport,
    imports.onRunImportFile,
    handleOpenClipboardImport
  );
  useWorkspaceImportRequests(clipboardImportNotice);
  return clipboardImportNotice;
}

export function WorkspaceLayoutMain(props: WorkspaceLayoutProps) {
  return <WorkspacePdfTopBars isImmersiveMode={props.layoutChrome.isImmersiveMode}>
    <WorkspaceMainContent {...props} />
  </WorkspacePdfTopBars>;
}

function useWorkspaceRightPanel(layoutChrome: WorkspaceLayoutProps['layoutChrome']) {
  const [activeRightPanelId, setActiveRightPanelId] = useState<WorkspaceRightPanelId>(() =>
    loadWorkspaceRightPanelPreference()
  );
  useEffect(() => {
    saveWorkspaceRightPanelPreference(activeRightPanelId);
  }, [activeRightPanelId]);

  const handleSelectRightPanel = useCallback((panelId: WorkspaceRightPanelId) => {
    if (isStructureViewOpen() && panelId === 'assistant') return setStructureAideShown(true);
    setActiveRightPanelId(panelId);
    if (layoutChrome.isRightSidebarCollapsed) {
      layoutChrome.onToggleRightSidebarVisibility();
    }
  }, [layoutChrome.isRightSidebarCollapsed, layoutChrome.onToggleRightSidebarVisibility]);

  useEffect(() => subscribeWorkspaceRightPanelRequests(handleSelectRightPanel), [handleSelectRightPanel]);
  useEffect(() => useWebPageRepairRequest.subscribe(({ pending }) => {
    if (pending) handleSelectRightPanel('assistant');
  }), [handleSelectRightPanel]);

  return { activeRightPanelId, handleSelectRightPanel, setActiveRightPanelId };
}

function WorkspaceMainContent(props: WorkspaceLayoutProps) {
  const t = useTranslation();
  const { imports, layoutChrome, navigation, settings, trash } = props;
  const pdfTopBars = usePdfTopBars();
  const isStructureOpen = useStructureViewController(props);
  useWorkspaceShellBridges(settings);
  const { activeRightPanelId, handleSelectRightPanel, setActiveRightPanelId } = useWorkspaceRightPanel(layoutChrome);
  const immersiveSource = useMemo(() => selectImmersiveReadingModeSource(props), [props]);
  const immersive = useImmersiveReadingMode(immersiveSource);
  const clipboardImportNotice = useWorkspaceImportNoticeController(imports, navigation);
  const gridProps = useMemo(() => ({
    ...props,
    imports: {
      ...imports,
      onRunImportFile: clipboardImportNotice.startFileImport,
      onStartClipboardImport: clipboardImportNotice.startClipboardImport
    }
  }), [clipboardImportNotice.startClipboardImport, clipboardImportNotice.startFileImport, imports, props]);
  const { handleOpenTrashView, handleSelectNode } = useWorkspaceSurfaceActions({
    onCloseImportManagement: imports.onCloseImportManagement,
    onOpenTrashView: trash.onOpenTrashView,
    onSelectNode: navigation.onSelectNode
  });

  const { onOpenSettings } = props.settings;
  const openFeedSettings = useCallback(() => onOpenSettings('feed'), [onOpenSettings]);
  const openWebPageRules = useCallback(() => onOpenSettings('import', SETTINGS_WEB_PAGE_RULES_SEARCH_ROW_ID), [onOpenSettings]);

  return (
    <main data-sidebar-tiers={layoutChrome.compactSidebars?.tiered || undefined} data-pdf-top-bars-floating={pdfTopBars.floating} data-pdf-top-bars-visible={pdfTopBars.visible} data-pdf-sidebar-hover={layoutChrome.compactSidebars?.hoverEnabled} aria-label={t('desktop.workspace.main')} data-floating-sidebar={layoutChrome.compactSidebars?.openSide ?? undefined} className="workspace-responsive-shell relative flex h-dvh flex-col overflow-hidden p-0" style={buildWorkspaceGridStyle(layoutChrome)}>
      <PdfWindowChrome isImmersiveMode={layoutChrome.isImmersiveMode || isStructureOpen} sidebarHoverEnabled={Boolean(layoutChrome.compactSidebars?.hoverEnabled)} leftSidebarVisible={!layoutChrome.isListCollapsed} />
      <FeedModeProvider onOpenNode={handleSelectNode} onOpenSettings={openFeedSettings} onOpenWebPageRules={openWebPageRules}>
        <FeedWorkspaceLayoutSync {...layoutChrome} activeRightPanelId={activeRightPanelId} setActiveRightPanelId={setActiveRightPanelId} />
        <WorkspaceMainChrome
          activeRightPanelId={activeRightPanelId}
          onOpenTrashView={handleOpenTrashView}
          onSelectRightPanel={handleSelectRightPanel}
          documentNodeId={trash.isViewingTrashNode ? trash.selectedTrashNodeId : navigation.activeNodeId}
          onSelectNode={handleSelectNode}
          immersive={immersive}
          gridProps={gridProps}
          titleBarProps={props}
        />
      </FeedModeProvider>
      {props.overlay}
      {renderWorkspaceActivityNotice(clipboardImportNotice)}
      <WorkspaceDemoImport />
      <WorkspaceRuntimeNotice />
      <WorkspaceAuxiliaryDialogs />
      <ImmersiveShortcutsOverlay visible={layoutChrome.isImmersiveMode && !immersive.isImmersiveEditing && immersive.isShortcutsOverlayOpen} />
      <ImportSourceWorkspace
        onOpenChange={(open) => (open ? imports.onOpenImportManagement() : imports.onCloseImportManagement())}
        onSelectNode={handleSelectNode}
        open={imports.isImportManagementOpen}
      />
      <WorkspaceSettingsOverlay {...selectWorkspaceSettingsOverlayProps(settings)} />
      <AttachmentManagerHost onOpenNode={(nodeId) => { settings.onCloseSettings(); handleSelectNode(nodeId); }} />
    </main>
  );
}

function renderWorkspaceGrid(args: {
  activeRightPanelId: WorkspaceRightPanelId;
  documentNodeId: string | null;
  immersive: ReturnType<typeof useImmersiveReadingMode>;
  onEnterImmersiveEdit: () => void;
  onSelectNode: (nodeId: string, focusAnchor?: NodeAnchorLink | null) => void;
  props: WorkspaceLayoutGridSource;
}) {
  const shouldSuppressSelectionRestore = () =>
    args.immersive.shouldSuppressSelectionRestore() || args.props.navigation.shouldSuppressNavigationSelectionRestore();

  return (
    <WorkspaceLayoutGrid
      activeRightPanelId={args.activeRightPanelId}
      documentNodeId={args.documentNodeId}
      isImmersiveEditing={args.immersive.isImmersiveEditing}
      onEnterImmersiveEdit={args.onEnterImmersiveEdit}
      onSelectNode={args.onSelectNode}
      onShouldSuppressSelectionRestore={shouldSuppressSelectionRestore}
      props={args.props}
    />
  );
}

function WorkspaceMainChrome({
  activeRightPanelId,
  documentNodeId,
  onOpenTrashView,
  onSelectNode,
  onSelectRightPanel,
  immersive,
  gridProps,
  titleBarProps
}: {
  activeRightPanelId: WorkspaceRightPanelId;
  documentNodeId: string | null;
  onOpenTrashView: () => void;
  onSelectNode: (nodeId: string, focusAnchor?: NodeAnchorLink | null) => void;
  onSelectRightPanel: (panelId: WorkspaceRightPanelId) => void;
  gridProps: WorkspaceLayoutGridSource;
  titleBarProps: WorkspaceTitleBarSource;
  immersive: ReturnType<typeof useImmersiveReadingMode>;
}) {
  return (
    <>
      <WorkspaceMainTitleBar
        activeRightPanelId={activeRightPanelId}
        onOpenTrashView={onOpenTrashView}
        onSelectRightPanel={onSelectRightPanel}
        props={titleBarProps}
      />
      {renderWorkspaceGrid({
        activeRightPanelId,
        documentNodeId,
        immersive,
        onEnterImmersiveEdit: immersive.enterImmersiveEdit,
        onSelectNode,
        props: gridProps
      })}
    </>
  );
}

function WorkspaceAuxiliaryDialogs() {
  return <>
    <WorkspacePublishDialogHosts />
    <ReviewCalendarDialog />
  </>;
}
