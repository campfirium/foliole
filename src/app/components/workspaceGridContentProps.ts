import type { WorkspaceListNodesById } from '../../features/nodes/model/workspaceListNode';
import { requestAideSettingsDialogOpen } from '../../features/settings/model/aideSettingsDialogRequests';
import { definedProps } from '../../shared/lib/definedProps';

import type { WorkspaceDocumentSurfaceProps } from './workspaceDocumentSurfaceProps';
import { resolveShowDocumentOutline } from './workspaceGridContentModel';
import type { WorkspaceGridColumnProps } from './workspaceLayoutGridContentColumns';
import type { WorkspaceListAreaProps } from './WorkspaceLayoutGridSections';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';
import type { WorkspaceListSplitterProps } from './WorkspaceListSplitter';
import type { WorkspaceRightSidebarProps } from './WorkspaceRightSidebar';
import type { WorkspaceRightSidebarSplitterProps } from './WorkspaceRightSidebarSplitter';
import type { WorkspaceRightPanelId } from './WorkspaceTopToolbar';

export type WorkspaceGridContentProjectionSource = Pick<
  WorkspaceLayoutProps,
  'document' | 'externalLibrary' | 'layoutChrome' | 'navigation' | 'nodeList' | 'review' | 'settings' | 'trash' | 'virtualView'
>;

export function selectWorkspaceGridColumnProps({
  activeRightPanelId,
  documentNodeId,
  documentSurfaceProps,
  externalOutlineDocument,
  isFeedOpen = false,
  listNodesById,
  outlineActivePosition,
  onSelectNode,
  onFocusTopicEditor,
  props
}: {
  activeRightPanelId: WorkspaceRightPanelId;
  documentNodeId: string | null;
  documentSurfaceProps: WorkspaceDocumentSurfaceProps;
  externalOutlineDocument: WorkspaceRightSidebarProps['outlineDocument'];
  /** Feed is open: the hidden library Topic is not the material the right sidebar works on. */
  isFeedOpen?: boolean;
  listNodesById: WorkspaceListNodesById;
  outlineActivePosition: number;
  onSelectNode: WorkspaceLayoutProps['navigation']['onSelectNode'];
  onFocusTopicEditor: (nodeId: string, origin: HTMLButtonElement) => boolean;
  props: WorkspaceGridContentProjectionSource;
}): WorkspaceGridColumnProps {
  return {
    documentSurfaceProps,
    showFeedDocumentOutline: resolveShowDocumentOutline({
      activeRightPanelId,
      isImmersiveMode: props.layoutChrome.isImmersiveMode,
      isRightSidebarCollapsed: props.layoutChrome.isRightSidebarCollapsed
    }),
    isImmersiveMode: props.layoutChrome.isImmersiveMode,
    isListCollapsed: props.layoutChrome.isListCollapsed,
    isRightSidebarCollapsed: props.layoutChrome.isRightSidebarCollapsed,
    compactSidebars: props.layoutChrome.compactSidebars,
    listAreaProps: selectWorkspaceListAreaProps({ listNodesById, onFocusTopicEditor, onSelectNode, props }),
    listSplitterProps: selectWorkspaceListSplitterProps(props),
    rightSidebarProps: selectWorkspaceRightSidebarProps({
      activeRightPanelId,
      documentNodeId,
      externalOutlineDocument,
      isFeedOpen,
      outlineActivePosition,
      onSelectNode,
      props
    }),
    rightSidebarSplitterProps: selectWorkspaceRightSidebarSplitterProps(props),
    studySessionCompleteSummaryProps: selectStudySessionCompleteSummaryProps(props)
  };
}

export function selectStudySessionCompleteSummaryProps(
  props: WorkspaceGridContentProjectionSource
): WorkspaceGridColumnProps['studySessionCompleteSummaryProps'] {
  if (!props.review.isStudyMode || props.review.reviewStatus !== 'completed') {
    return null;
  }
  if (!props.review.reviewSummary.canContinueReading) {
    return null;
  }
  return {
    completedAt: props.review.reviewSummary.completedAt,
    createdItemCount: props.review.reviewSummary.createdItemCount,
    createdTopicCount: props.review.reviewSummary.createdTopicCount,
    readingElapsedMs: props.review.reviewSummary.readingElapsedMs,
    readTopicCount: props.review.reviewSummary.readTopicCount,
    reviewElapsedMs: props.review.reviewSummary.reviewElapsedMs,
    reviewedItemCount: props.review.reviewSummary.reviewedItemCount,
    reviewSessionMode: props.review.reviewSessionMode,
    sessionStartedAt: props.review.reviewSummary.sessionStartedAt
  };
}

function selectWorkspaceListAreaProps({
  listNodesById,
  onSelectNode,
  onFocusTopicEditor,
  props
}: {
  listNodesById: WorkspaceListNodesById;
  onSelectNode: WorkspaceLayoutProps['navigation']['onSelectNode'];
  onFocusTopicEditor: (nodeId: string, origin: HTMLButtonElement) => boolean;
  props: WorkspaceGridContentProjectionSource;
}): WorkspaceListAreaProps {
  return {
    activeNodeId: props.navigation.activeNodeId,
    browseRootNodeId: props.nodeList.browseRootNodeId,
    activeVirtualNodeId: props.virtualView.activeVirtualNodeId ?? null,
    externalEntriesByFolderId: props.externalLibrary.externalEntriesByFolderId,
    externalFolders: props.externalLibrary.externalFolders,
    externalSelection: props.externalLibrary.externalSelection,
    isExternalViewOpen: props.externalLibrary.isExternalViewOpen,
    isStudyMode: props.review.isStudyMode,
    isTrashViewOpen: props.trash.isTrashViewOpen,
    isVirtualViewOpen: props.virtualView.isVirtualViewOpen,
    listNodesById,
    nodesById: props.nodeList.nodesById,
    nodeOrder: props.nodeList.nodeOrder,
    onCreateChildNode: props.nodeList.onCreateChildNode,
    onFocusTopicEditor,
    onOpenMoveToNode: props.nodeList.onOpenMoveToNode,
    onOpenPostponeTopicPanel: props.review.onOpenPostponeTopicPanel,
    onOpenNotesView: props.nodeList.onOpenNotesView,
    onOpenExternalSelection: props.externalLibrary.onOpenExternalSelection,
    onOpenExternalLibrarySettings: props.externalLibrary.onOpenExternalLibrarySettings,
    onChangeExternalFolder: props.externalLibrary.onChangeExternalFolder,
    onRemoveExternalFolder: props.externalLibrary.onRemoveExternalFolder,
    onRescanExternalFolder: props.externalLibrary.onRescanExternalFolder,
    onOpenTrashView: props.trash.onOpenTrashView,
    onOpenVirtualView: props.virtualView.onOpenVirtualView,
    onSelectNode,
    onSelectNodeInVirtualView: props.navigation.onSelectNodeInVirtualView,
    onSelectTrashNode: props.trash.onSelectTrashNode,
    reviewCurrentNodeId: props.review.reviewCurrentNodeId,
    selectedTrashNodeId: props.trash.selectedTrashNodeId,
    trashedNodeIds: props.trash.trashedNodeIds,
    ...definedProps({ isWorkspaceHydrated: props.layoutChrome.isWorkspaceHydrated })
  };
}

function selectWorkspaceListSplitterProps(
  props: WorkspaceGridContentProjectionSource
): WorkspaceListSplitterProps {
  return {
    isCollapsed: props.layoutChrome.isListCollapsed,
    isResizingList: props.layoutChrome.isResizingList,
    listWidth: props.layoutChrome.listWidth,
    onResetLayout: props.layoutChrome.onResetLayout,
    onSplitterKeyDown: props.layoutChrome.onSplitterKeyDown,
    onSplitterPointerDown: props.layoutChrome.onSplitterPointerDown
  };
}

function selectWorkspaceRightSidebarProps({
  activeRightPanelId,
  documentNodeId,
  externalOutlineDocument,
  isFeedOpen,
  outlineActivePosition,
  onSelectNode,
  props
}: {
  activeRightPanelId: WorkspaceRightPanelId;
  documentNodeId: string | null;
  externalOutlineDocument: WorkspaceRightSidebarProps['outlineDocument'];
  isFeedOpen: boolean | undefined;
  outlineActivePosition: number;
  onSelectNode: WorkspaceLayoutProps['navigation']['onSelectNode'];
  props: WorkspaceGridContentProjectionSource;
}): WorkspaceRightSidebarProps {
  return {
    activePanelId: activeRightPanelId,
    activeNodeId: documentNodeId,
    assistantActiveNodeId: isFeedOpen || props.externalLibrary.isExternalViewOpen
      ? null
      : resolveAssistantMainPanelNodeId({ documentNodeId, props }),
    outlineActivePosition,
    editorAdapterRef: props.document.editorAdapterRef,
    nodeOrder: props.nodeList.nodeOrder,
    nodesById: props.nodeList.nodesById,
    onRevealAnchorInDocument: props.document.onRevealAnchorInDocument,
    onRevealDocumentPosition: props.document.onRevealDocumentPosition,
    onOpenModelSettings: requestAideSettingsDialogOpen,
    onSelectBreadcrumbNode: props.navigation.onSelectBreadcrumbNode,
    onSelectNode,
    reviewActiveQueueNodeIds: props.review.reviewQueueNodeIds,
    reviewCurrentNodeId: props.review.reviewCurrentNodeId,
    reviewFlowWindow: props.review.reviewFlowWindow,
    reviewQueueNodeIds: props.review.reviewPanelQueueNodeIds,
    trashedNodeIds: props.trash.trashedNodeIds,
    ...definedProps({
      isWorkspaceHydrated: props.layoutChrome.isWorkspaceHydrated,
      outlineDocument: externalOutlineDocument
    })
  };
}

export function resolveAssistantMainPanelNodeId({
  documentNodeId,
  props
}: {
  documentNodeId: string | null;
  props: Pick<WorkspaceGridContentProjectionSource, 'virtualView'>;
}) {
  if (props.virtualView.isVirtualViewOpen && props.virtualView.activeVirtualNodeId) {
    return props.virtualView.activeVirtualNodeId;
  }
  return documentNodeId;
}

function selectWorkspaceRightSidebarSplitterProps(
  props: WorkspaceGridContentProjectionSource
): WorkspaceRightSidebarSplitterProps {
  return {
    isCollapsed: props.layoutChrome.isRightSidebarCollapsed,
    isResizingRightSidebar: props.layoutChrome.isResizingRightSidebar,
    onResetLayout: props.layoutChrome.onResetLayout,
    onRightSidebarSplitterKeyDown: props.layoutChrome.onRightSidebarSplitterKeyDown,
    onRightSidebarSplitterPointerDown: props.layoutChrome.onRightSidebarSplitterPointerDown,
    rightSidebarWidth: props.layoutChrome.rightSidebarWidth
  };
}
