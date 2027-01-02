import type { DailyFlowView } from '../../../lib/core/flow/dailyFlowViewContract';
import type { NodeKind } from '../../../lib/core/nodes/nodeKind';
import type {
  EditorOperationHistoryInput,
  EditorOperationHistoryState
} from '../../features/editor/model/editorOperationHistory';
import type { Node, NodeAnchorLink, NodeImageRegionGroup } from '../../features/nodes/model/nodeTypes';
import type { ReviewSessionMode } from '../../features/review/model/reviewSessionMode';
import type { ReviewGrade } from '../../features/review/model/reviewTypes';
import type { ReviewSchedulerSettingsContextValue } from '../../features/settings/context/reviewSchedulerSettingsContext';
import { getDemoRuntimeNowIso } from '../../shared/platform/runtime/demoRuntime';
import type { NodeViewState, ReviewSessionState, WorkspaceState } from '../../store/workspaceStore';
import type { ReadReviewTopicOptions } from '../../store/workspaceStore';

import {
  createAnswerChangeHandler,
  createEditorChangeHandler,
  createEditorReadyHandler,
  createEditorRedoHandler,
  createEditorUndoHandler,
  createNodeContentChangeHandler,
  type SelectNodeHandler
} from './appControllerEditorHandlers';
import type { useCurrentReviewPreview } from './appControllerHelpers';
import { createLayoutDataArgs } from './appControllerLayoutData';
import { createSelectTrashNodeHandler } from './appControllerNavHandlers';
import { createPastedTextAnchorsHandler } from './appControllerPastedTextAnchors';
import { createReadingPositionHandlers } from './appControllerReadingPosition';
import { createPersistPdfViewState, createRevealAnchorInDocument, createRevealDocumentPosition, createRevealDocumentSelection, createResolveDocumentPositionAtViewportY, createToggleBothSidebarVisibility, createToggleListVisibility, createToggleRightSidebarVisibility } from './appControllerRuntimeActions';
import {
  createOpenExternalSelection,
  createOpenNotesView,
  createOpenReviewView,
  createSelectNode,
  createToggleTrashView,
  createToggleVirtualView
} from './appControllerTrashViewHandlers';
import { buildLayoutProps } from './layoutPropsBuilder';
import type { StartStudyModeOptions } from './reviewModeSessionActions';
import { runNodeCreationWithEditorFocus } from './runNodeCreationWithEditorFocus';
import {
  createCloseSettingsHandler,
  createOpenSettingsHandler,
  openExternalLibrarySettings
} from './settingsOverlayRequest';
import type { useAppRuntime } from './useAppRuntime';
import type { useEditorContextCommands } from './useEditorContextCommands';
import type { useExternalLibraryView } from './useExternalLibraryView';
import type { useListResizer } from './useListResizer';
import type { useRightSidebarResizer } from './useRightSidebarResizer';
import type { useTrashView } from './useTrashView';
import type { useVirtualNodeView } from './useVirtualNodeView';
import type { useWorkspaceNavigation } from './useWorkspaceNavigation';

export interface BuildControllerLayoutPropsArgs {
  dailyFlowView?: DailyFlowView | undefined;
  activeNode: Node | undefined;
  canStartStudyMode: boolean;
  editorCtx: ReturnType<typeof useEditorContextCommands>;
  exitStudyMode: () => void;
  isWorkspaceHydrated: boolean;
  isReviewEditing: boolean;
  isStudyMode: boolean;
  priorityQuickSet: {
    enter: () => boolean;
    isActive: boolean;
    shortcutLabel: string;
  };
  reviewTopicDelayPanel: {
    open: (nodeId?: string | null) => boolean;
  };
  onReviewQueueEmpty: () => void;
  listResize: ReturnType<typeof useListResizer>;
  nav: ReturnType<typeof useWorkspaceNavigation>;
  nowIso: string;
  reviewPreview: ReturnType<typeof useCurrentReviewPreview>;
  reviewSettings: ReviewSchedulerSettingsContextValue;
  resumeReviewItem: () => void;
  rightSidebarResize: ReturnType<typeof useRightSidebarResizer>;
  runtime: ReturnType<typeof useAppRuntime>;
  selectedTrashNode: Node | undefined;
  startStudyMode: (options?: StartStudyModeOptions) => void;
  trash: ReturnType<typeof useTrashView>;
  externalView: ReturnType<typeof useExternalLibraryView>;
  virtualView: ReturnType<typeof useVirtualNodeView>;
  ws: {
    activeNodeId: string | null;
    browseRootNodeId: string;
    createChildNode: (parentNodeId: string, content?: string, kind?: NodeKind) => Promise<string | null>;
    createHighlightNodeFromSelection: (
      parentNodeId: string,
      content: string,
      anchorId?: string,
      anchorLink?: NodeAnchorLink,
      imageRegions?: NodeImageRegionGroup[] | null
    ) => Promise<string | null>;
    createVirtualNode: () => Promise<string | null>;
    createRootNode: (content?: string, kind?: NodeKind) => Promise<string | null>;
    deleteEditorAnnotationNodes: (nodeIds: string[]) => void;
    exitReviewSession: () => void;
    gradeReviewCard: (grade: ReviewGrade, now?: string) => Promise<boolean>;
    readReviewTopic: WorkspaceState['readReviewTopic'];
    postponeReviewTopic: (now?: string) => Promise<boolean>;
    setReviewTopicDelay: (nodeId: string, delayLevel: number, now?: string) => Promise<boolean>;
    dismissReviewTopic: (now?: string) => Promise<boolean>;
    revisitReviewTopicSoon: WorkspaceState['revisitReviewTopicSoon'];
    isListCollapsed: boolean;
    isRightSidebarCollapsed: boolean;
    listWidth: number;
    nodeOrder: string[];
    nodesById: Record<string, Node>;
    nodeViewById: Record<string, NodeViewState | undefined>;
    resetLayout: () => void;
    continueReviewSessionReading: WorkspaceState['continueReviewSessionReading'];
    resumeReviewSession: (now?: string) => string | false | Promise<string | false>;
    revealReviewAnswer: () => void;
    reviewSession: ReviewSessionState;
    reviewSessionMode: ReviewSessionMode;
    rightSidebarWidth: number;
    setReviewSessionMode: (mode: ReviewSessionMode, now?: string) => void;
    setListCollapsed: (collapsed: boolean) => void;
    setListWidth: (width: number) => void;
    setNodeViewState: (nodeId: string, viewState: NodeViewState) => void;
    setActiveNode: WorkspaceState['setActiveNode'];
    setBrowseRootNode: (nodeId: string) => void;
    setRightSidebarCollapsed: (collapsed: boolean) => void;
    setRightSidebarWidth: (width: number) => void;
    startReviewSession: WorkspaceState['startReviewSession'];
    trashedNodeIds: string[];
    pushEditorOperationEntry: (entry: EditorOperationHistoryInput) => void;
    undoEditorOperation: WorkspaceState['undoEditorOperation'];
    redoEditorOperation: WorkspaceState['redoEditorOperation'];
    updateNodeContent: WorkspaceState['updateNodeContent'];
    updateNodeDerivedTitle: (nodeId: string, content?: string) => Promise<boolean>;
    updateHighlightAnchorRange?: (highlightNodeId: string, range: { from: number; to: number }) => boolean;
    updateVirtualNodeFilter: (nodeId: string, value: string) => void;
    updateNodeDesiredRetention: (nodeId: string, desiredRetention: number | null) => void;
    updateNodePriority: (nodeId: string, priority: number | null) => void;
    updateNodeShortTerm: (nodeId: string, enableShortTerm: boolean | null) => void;
    updateNodeReveal: WorkspaceState['updateNodeReveal'];
    isHydrated: boolean;
    editorOperationHistory: EditorOperationHistoryState;
  };
  runImportDirectory: () => Promise<boolean>;
  runClipboardImport: () => Promise<boolean>;
  runImportFile: (options?: { onImportStarted?: () => void }) => Promise<boolean>;
}

export function buildAppControllerLayoutProps(args: BuildControllerLayoutPropsArgs) {
  const onSelectNode = createSelectNode(args);
  return buildLayoutProps({
    ...createLayoutDataArgs(args, onSelectNode),
    ...createLayoutHandlerArgs(args, onSelectNode)
  });
}

function createWidthSetters(args: BuildControllerLayoutPropsArgs) {
  return { onSetListWidth: args.ws.setListWidth, onSetRightSidebarWidth: args.ws.setRightSidebarWidth };
}

function createLayoutHandlerArgs(
  args: BuildControllerLayoutPropsArgs,
  onSelectNode: SelectNodeHandler
) {
  const documentHandlers = createLayoutDocumentHandlers(args);

  return {
    onAnswerChange: createAnswerChangeHandler(args),
    onEditorChange: createEditorChangeHandler(args),
    onEditorUndo: createEditorUndoHandler(args),
    onEditorRedo: createEditorRedoHandler(args),
    onFinalizeNodeTitle: args.ws.updateNodeDerivedTitle,
    onRegisterEditorDraftFlush: args.runtime.registerPendingEditorDraftFlush,
    onEnterPriorityQuickSet: args.priorityQuickSet.enter,
    onOpenPostponeTopicPanel: args.reviewTopicDelayPanel.open,
    onNodeContentChange: createNodeContentChangeHandler(args),
    setNodeViewState: args.ws.setNodeViewState,
    onEditorReady: createEditorReadyHandler(args),
    ...documentHandlers,
    ...createReadingPositionHandlers(args),
    onNodeDesiredRetentionChange: (nodeId: string, desiredRetention: number | null) => args.ws.updateNodeDesiredRetention(nodeId, desiredRetention),
    onNodePriorityChange: (nodeId: string, priority: number | null) => args.ws.updateNodePriority(nodeId, priority),
    onNodeShortTermChange: (nodeId: string, enableShortTerm: boolean | null) => args.ws.updateNodeShortTerm(nodeId, enableShortTerm),
    onOpenMoveToNode: args.runtime.openMoveToNodePalette,
    onOpenSettings: createOpenSettingsHandler(args.runtime),
    onOpenExternalView: args.externalView.openExternalFolder,
    onOpenExternalSelection: createOpenExternalSelection(args),
    onOpenExternalLibrarySettings: () => openExternalLibrarySettings(args.runtime),
    onChangeExternalFolder: args.externalView.changeExternalFolder,
    onRemoveExternalFolder: args.externalView.removeExternalFolder,
    onRescanExternalFolder: args.externalView.rescanExternalFolder,
    onCloseSettings: createCloseSettingsHandler(args.runtime),
    onOpenImportManagement: () => args.runtime.setIsImportManagementOpen(true),
    onCloseImportManagement: () => args.runtime.setIsImportManagementOpen(false),
    onEnterImmersiveEdit: () => undefined,
    onEnterImmersiveMode: () => args.runtime.setIsImmersiveMode(true), onExitImmersiveMode: () => args.runtime.setIsImmersiveMode(false),
    onOpenTrashView: createToggleTrashView(args),
    onOpenVirtualView: createToggleVirtualView(args),
    onResetLayout: args.ws.resetLayout,
    onRunImportFile: args.runImportFile,
    onRunImportFolder: args.runImportDirectory,
    onStartClipboardImport: args.runClipboardImport,
    onSelectNode,
    onSelectTrashNode: createSelectTrashNodeHandler(args),
    onRightSidebarSplitterKeyDown: args.rightSidebarResize.handleRightSidebarSplitterKeyDown,
    onRightSidebarSplitterPointerDown: args.rightSidebarResize.handleRightSidebarSplitterPointerDown,
    onSplitterKeyDown: args.listResize.handleSplitterKeyDown,
    onSplitterPointerDown: args.listResize.handleSplitterPointerDown,
    onToggleListVisibility: createToggleListVisibility(args),
    onToggleBothSidebarVisibility: createToggleBothSidebarVisibility(args),
    onToggleImmersiveMode: () => args.runtime.setIsImmersiveMode((current) => !current),
    onToggleRightSidebarVisibility: createToggleRightSidebarVisibility(args),
    ...createWidthSetters(args),
    updateGrade: (grade: ReviewGrade) => args.ws.gradeReviewCard(grade, getDemoRuntimeNowIso()),
    readReviewTopic: (_now?: string, options?: ReadReviewTopicOptions) => args.ws.readReviewTopic(getDemoRuntimeNowIso(), options),
    postponeReviewTopic: () => args.ws.postponeReviewTopic(getDemoRuntimeNowIso()),
    dismissReviewTopic: () => args.ws.dismissReviewTopic(getDemoRuntimeNowIso()),
    revisitReviewTopicSoon: () => args.ws.revisitReviewTopicSoon(getDemoRuntimeNowIso()),
    priorityQuickSetShortcutLabel: args.priorityQuickSet.shortcutLabel
  };
}

export function createFlushBeforeCreateChildNode(args: BuildControllerLayoutPropsArgs) {
  return async (parentNodeId: string, content = '', kind: NodeKind = 'topic') => {
    if (!args.runtime.flushActiveEditorTransaction(args.ws.activeNodeId)) {
      args.runtime.flushPendingEditorDraft();
    }
    await args.runtime.flushPendingEditorDraftImmediately();
    if (kind !== 'topic' || content.length > 0) return args.ws.createChildNode(parentNodeId, content, kind);
    return runNodeCreationWithEditorFocus({
      create: () => args.ws.createChildNode(parentNodeId, content, kind),
      focus: () => args.runtime.editorRef.current?.focus()
    });
  };
}

function createLayoutDocumentHandlers(args: BuildControllerLayoutPropsArgs) {
  return {
    onCreateChildNode: createFlushBeforeCreateChildNode(args),
    onOpenNotesView: createOpenNotesView(args),
    onOpenReviewView: createOpenReviewView(args),
    onReviewQueueEmpty: args.onReviewQueueEmpty,
    onPastedTextAnchors: createPastedTextAnchorsHandler(args),
    onPersistPdfViewState: createPersistPdfViewState(args),
    onRevealAnchorInDocument: createRevealAnchorInDocument(args),
    onRevealDocumentPosition: createRevealDocumentPosition(args),
    onRevealDocumentSelection: createRevealDocumentSelection(args),
    onResolveDocumentPositionAtViewportY: createResolveDocumentPositionAtViewportY(args)
  };
}
