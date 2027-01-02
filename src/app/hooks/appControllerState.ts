import { useEffect, useSyncExternalStore } from 'react';

import type { Node } from '../../features/nodes/model/nodeTypes';
import { VIRTUAL_PUBLISHED_NODE_ID } from '../../features/nodes/model/specialNodes';
import { useAppearanceSettings } from '../../features/settings/context/AppearanceSettingsProvider';
import { definedProps } from '../../shared/lib/definedProps';
import { subscribeOpenFoliolePublishedTopics } from '../../shared/platform/runtime/foliolePublishedNavigation';
import { useLibraryCovered } from '../components/feed/feedViewStore';

import {
  useActiveNodeReadingPositionRestore,
  useNavigationReadingPosition
} from './appControllerNavigationReadingPosition';
import { flushVisibleReadingJump, useSaveActiveNodeView } from './appControllerSaveActiveNodeView';
import { useWorkspaceSelectors } from './appWorkspaceSelectors';
import { getDailyFlowClockNow, subscribeDailyFlowClock } from './dailyFlowClock';
import { useAppRuntime } from './useAppRuntime';
import { useEditorContextCommands } from './useEditorContextCommands';
import { useWorkspaceFeedEnterCleanup } from './useFeedEnterCleanup';
import { useListResizer } from './useListResizer';
import { useReadingProgressSync } from './useReadingProgressSync';
import { useRemovedSourcesWarmup } from './useRemovedSourcesWarmup';
import { useRightSidebarResizer } from './useRightSidebarResizer';
import { useWorkspaceActiveNodeDocument } from './useWorkspaceActiveNodeDocument';
import { useWorkspaceNavigation } from './useWorkspaceNavigation';
import { useWorkspaceSpecialViews } from './useWorkspaceSpecialViews';
import { useWorkspaceStudyModeState } from './useWorkspaceStudyModeState';

export { useWorkspaceSelectors };

type WorkspaceControllerStateInput = ReturnType<typeof useWorkspaceSelectors>;

/**
 * The workspace's Flow clock: it moves when a Flow view's availability can next change, not on a fixed tick.
 * Actions that record a time read the current time themselves.
 */
export function useNowIso() {
  return useSyncExternalStore(subscribeDailyFlowClock, getDailyFlowClockNow);
}

function useWorkspaceReadingProgressPersistence(args: {
  activeNodeId: string | null;
  browseRootNodeId: string;
  editorRef: ReturnType<typeof useAppRuntime>['editorRef'];
  isImmersiveMode: boolean;
  isViewingTrashNode: boolean;
  isWorkspaceHydrated: boolean;
  nodeViewById: ReturnType<typeof useWorkspaceSelectors>['nodeViewById'];
  onProgrammaticScroll: (nodeId: string) => void;
  onUserScroll: (nodeId: string) => void;
  readingPositionRef: ReturnType<typeof useAppRuntime>['readingPositionRef'];
  readingPositionSyncRef: ReturnType<typeof useAppRuntime>['readingPositionSyncRef'];
  readingResumeContextRef: ReturnType<typeof useAppRuntime>['readingResumeContextRef'];
  readingResumeMovedNodeIdRef: ReturnType<typeof useAppRuntime>['readingResumeMovedNodeIdRef'];
  setNodeViewState: ReturnType<typeof useWorkspaceSelectors>['setNodeViewState'];
}) {
  useReadingProgressSync({
    activeNodeId: args.activeNodeId,
    browseRootNodeId: args.browseRootNodeId,
    editorRef: args.editorRef,
    getReadingPositionSelection: () =>
      args.readingPositionRef.current.nodeId === args.activeNodeId ? args.readingPositionRef.current.selection : null,
    getReadingPositionSyncState: () =>
      args.readingPositionSyncRef.current.nodeId === args.activeNodeId ? args.readingPositionSyncRef.current.state : null,
    getReadingResumeContext: () => args.readingResumeContextRef?.current ?? null,
    takeReadingResumeMovement: nodeId => {
      if (args.readingResumeMovedNodeIdRef?.current !== nodeId) return false;
      args.readingResumeMovedNodeIdRef.current = null;
      return true;
    },
    isImmersiveMode: args.isImmersiveMode,
    isViewingTrashNode: args.isViewingTrashNode,
    isWorkspaceHydrated: args.isWorkspaceHydrated,
    nodeViewById: args.nodeViewById,
    onProgrammaticScroll: args.onProgrammaticScroll,
    onUserScroll: args.onUserScroll,
    setNodeViewState: args.setNodeViewState
  });
}

function useWorkspaceEditorController(
  ws: WorkspaceControllerStateInput,
  runtime: ReturnType<typeof useAppRuntime>,
  activeNode: Node | undefined,
  saveActiveNodeView: ReturnType<typeof useSaveActiveNodeView>,
  navigationReadingPosition: ReturnType<typeof useNavigationReadingPosition>
) {
  const { selectionToolbarEnabled } = useAppearanceSettings();
  const feedViewOpen = useLibraryCovered();
  const nav = useWorkspaceNavigation({
    activeNodeContent: activeNode?.content ?? null,
    activeNodeId: ws.activeNodeId,
    activeNodeParentId: activeNode?.parentNodeId ?? null,
    applyNavigationReadingPosition: navigationReadingPosition.applyNavigationReadingPosition,
    backStackSize: ws.navigation.backStack.length,
    closeContextMenu: () => undefined,
    editorRef: runtime.editorRef,
    flushActiveEditorTransaction: runtime.flushActiveEditorTransaction,
    flushPendingEditorDraft: runtime.flushPendingEditorDraft,
    flushPendingEditorDraftImmediately: runtime.flushPendingEditorDraftImmediately,
    forwardStackSize: ws.navigation.forwardStack.length,
    goBack: ws.goBack,
    goForward: ws.goForward,
    goToLastChild: ws.goToLastChild,
    goToParent: ws.goToParent,
    jumpToAncestorNode: ws.jumpToAncestorNode,
    nodesById: ws.nodesById,
    nodeViewById: ws.nodeViewById,
    openNode: ws.openNode,
    saveActiveNodeView
  });
  const editorCtx = useEditorContextCommands({
    activeNodeId: ws.activeNodeId,
    createChildNode: ws.createChildNode,
    createFormulaClozeNode: ws.createFormulaClozeNode,
    createHighlightNodeFromSelection: ws.createHighlightNodeFromSelection,
    createImageClozeNodes: ws.createImageClozeNodes,
    createQANodeFromSelection: ws.createQANodeFromSelection,
    deleteEditorAnnotationNodes: ws.deleteEditorAnnotationNodes,
    deleteImageClozeRegion: ws.deleteImageClozeRegion,
    editorRef: runtime.editorRef,
    flushPendingEditorDraft: runtime.flushPendingEditorDraft,
    isTrashViewOpen: runtime.isViewingTrashNode,
    trashedNodeIds: ws.trashedNodeIds,
    nodesById: ws.nodesById,
    onExitImmersiveMode: () => runtime.setIsImmersiveMode(false),
    onSelectNode: (nodeId) => nav.handleSelectNode(nodeId),
    selectionToolbarEnabled,
    surfacesSuspended: feedViewOpen,
    updateNodeContent: ws.updateNodeContent,
    ...definedProps({ activeNode })
  });
  return { editorCtx, nav };
}

function useEditorDraftCloseFlushRegistration(
  isWorkspaceHydrated: boolean,
  flushPendingEditorDraftImmediately: () => Promise<boolean>
) {
  useEffect(() => {
    if (!isWorkspaceHydrated) {
      return;
    }
    const flushEditorBeforeClose = async () => {
      const draftFlushed = await flushPendingEditorDraftImmediately();
      return draftFlushed;
    };
    window.__folioleFlushPendingEditorDraftBeforeClose = flushEditorBeforeClose;
    return () => {
      if (window.__folioleFlushPendingEditorDraftBeforeClose === flushEditorBeforeClose) {
        delete window.__folioleFlushPendingEditorDraftBeforeClose;
      }
    };
  }, [flushPendingEditorDraftImmediately, isWorkspaceHydrated]);
}

function usePublishedTopicsNavigation(
  runtime: ReturnType<typeof useAppRuntime>,
  virtualView: ReturnType<typeof useWorkspaceSpecialViews>['virtualView']
) {
  useEffect(() => subscribeOpenFoliolePublishedTopics(() => {
    runtime.setIsSettingsOpen(false);
    virtualView.openVirtualView(VIRTUAL_PUBLISHED_NODE_ID);
  }), [runtime.setIsSettingsOpen, virtualView.openVirtualView]);
}

function useWorkspaceActiveDocuments(activeNodeId: string | null, selectedTrashNodeId: string | null) {
  useWorkspaceActiveNodeDocument(activeNodeId);
  useWorkspaceActiveNodeDocument(selectedTrashNodeId, { includeTrashed: true, keepWarm: true });
}

export function useWorkspaceControllerState(
  ws: WorkspaceControllerStateInput,
  isWorkspaceHydrated: boolean,
  nowIso = new Date().toISOString(),
  isReviewSchedulerSettingsReady = true
) {
  const { externalView, trash, virtualView } = useWorkspaceSpecialViews(ws);
  useWorkspaceActiveDocuments(ws.activeNodeId, trash.selectedTrashNodeId);
  const activeNode = ws.activeNodeId ? ws.nodesById[ws.activeNodeId] : undefined;
  useRemovedSourcesWarmup(isWorkspaceHydrated);
  const selectedTrashNode = trash.selectedTrashNodeId ? ws.nodesById[trash.selectedTrashNodeId] : undefined;
  const runtime = useAppRuntime(ws.listWidth, ws.rightSidebarWidth);
  usePublishedTopicsNavigation(runtime, virtualView);
  const study = useWorkspaceStudyModeState({ isReviewSchedulerSettingsReady, nowIso, ws });
  useWorkspaceFeedEnterCleanup(ws, study, runtime);
  const listResize = useListResizer(ws.listWidth, ws.setListWidth);
  const rightSidebarResize = useRightSidebarResizer(ws.rightSidebarWidth, ws.setRightSidebarWidth);
  const navigationReadingPosition = useNavigationReadingPosition(runtime, ws.nodeViewById, ws.setNodeViewState, ws.nodesById);
  useActiveNodeReadingPositionRestore(runtime, ws.activeNodeId, ws.nodeViewById, isWorkspaceHydrated);
  const saveActiveNodeView = useSaveActiveNodeView(runtime, ws);
  const { editorCtx, nav } = useWorkspaceEditorController(
    ws,
    runtime,
    activeNode,
    saveActiveNodeView,
    navigationReadingPosition
  );
  useEditorDraftCloseFlushRegistration(isWorkspaceHydrated, runtime.flushPendingEditorDraftBeforeClose);
  useWorkspaceReadingProgressPersistence({
    activeNodeId: ws.activeNodeId,
    browseRootNodeId: ws.browseRootNodeId,
    editorRef: runtime.editorRef,
    isImmersiveMode: runtime.isImmersiveMode,
    isViewingTrashNode: runtime.isViewingTrashNode,
    isWorkspaceHydrated,
    nodeViewById: ws.nodeViewById,
    onProgrammaticScroll: nodeId => flushVisibleReadingJump(runtime, nodeId),
    onUserScroll: nodeId => { if (runtime.readingResumeMovedNodeIdRef) runtime.readingResumeMovedNodeIdRef.current = nodeId; },
    readingPositionRef: runtime.readingPositionRef,
    readingPositionSyncRef: runtime.readingPositionSyncRef,
    readingResumeContextRef: runtime.readingResumeContextRef,
    readingResumeMovedNodeIdRef: runtime.readingResumeMovedNodeIdRef,
    setNodeViewState: ws.setNodeViewState
  });
  return {
    activeNode,
    editorCtx,
    listResize,
    nav,
    rightSidebarResize,
    runtime,
    selectedTrashNode,
    study,
    trash,
    externalView,
    virtualView
  };
}
