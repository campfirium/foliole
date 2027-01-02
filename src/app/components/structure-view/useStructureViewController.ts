import { useContext, useEffect, useLayoutEffect } from 'react';

import { bindConnectedEditorAdapter } from '../../../features/editor/adapters/editorAdapterConnection';
import { useFeaturePreviewVisible } from '../../../shared/config/featurePreviews';
import { useDismissibleSurface } from '../../../shared/ui/useDismissibleSurface';
import { DiveFlowCheckpointContext } from '../diveFlowActionContext';
import { useLibraryCovered } from '../feed/feedViewStore';
import type { WorkspaceLayoutProps } from '../workspaceLayoutGroupedProps';

import { commitStructureDraft } from './structureDraft';
import { listenForStructureSwitch } from './structureTabSwitch';
import { canOpenStructureView, subscribeStructureViewToggle } from './structureViewAvailability';
import { followEditorCaret, followEditorStructure } from './structureViewEditor';
import { closeStructureView, isStructureViewOpen, openStructureView, setStructureWindowWidth, useStructureViewStore } from './structureViewStore';

function useStructureViewAvailable(props: WorkspaceLayoutProps) {
  const checkpoint = useContext(DiveFlowCheckpointContext);
  const { activeNodeId } = props.navigation;
  return canOpenStructureView({
    activeNode: activeNodeId ? props.nodeList.nodesById[activeNodeId] : undefined,
    isEditorReadOnly: props.document.isEditorReadOnly,
    isExternalViewOpen: props.externalLibrary.isExternalViewOpen,
    isFeatureVisible: useFeaturePreviewVisible('structureView'),
    isFeedViewOpen: useLibraryCovered(),
    isImmersiveMode: props.layoutChrome.isImmersiveMode,
    isReviewing: props.review.isStudyMode || Boolean(checkpoint),
    isTrashViewOpen: props.trash.isTrashViewOpen || props.trash.isViewingTrashNode,
    isVirtualViewOpen: props.virtualView.isVirtualViewOpen
  });
}

/** Opens and closes the view, and keeps its sections in step with the text while it is open. */
export function useStructureViewController(props: WorkspaceLayoutProps) {
  const openNodeId = useStructureViewStore(state => state.nodeId);
  const isAvailable = useStructureViewAvailable(props);
  const { activeNodeId } = props.navigation;
  const { editorAdapterRef } = props.document;
  const isOpen = openNodeId !== null;

  useEffect(() => {
    useStructureViewStore.setState({ canOpen: isAvailable });
    return () => useStructureViewStore.setState({ canOpen: false });
  }, [isAvailable]);
  useEffect(() => subscribeStructureViewToggle(() => {
    if (isStructureViewOpen()) {
      commitStructureDraft();
      closeStructureView();
    } else if (isAvailable && activeNodeId) openStructureView(activeNodeId);
  }), [activeNodeId, isAvailable]);
  useLayoutEffect(() => {
    if (!isOpen || (isAvailable && openNodeId === activeNodeId)) return;
    // Feed and the like cover the editor without unmounting it. Once another topic is active, the editor may already hold its text.
    if (openNodeId === activeNodeId) commitStructureDraft();
    closeStructureView();
  }, [activeNodeId, isAvailable, isOpen, openNodeId]);
  useLayoutEffect(() => {
    if (!isOpen) return undefined;
    const unbind = bindConnectedEditorAdapter(editorAdapterRef, followEditorStructure);
    const followCaret = () => followEditorCaret(editorAdapterRef);
    const followWindow = () => setStructureWindowWidth(window.innerWidth);
    const followSelection = () => {
      if (document.activeElement?.closest('[data-workspace-document-focus-target]')) followCaret();
    };
    followCaret();
    const unlisten = listenForStructureSwitch(editorAdapterRef);
    document.addEventListener('selectionchange', followSelection);
    window.addEventListener('resize', followWindow);
    return () => {
      unbind();
      unlisten();
      document.removeEventListener('selectionchange', followSelection);
      window.removeEventListener('resize', followWindow);
    };
  }, [editorAdapterRef, isOpen]);
  useEffect(() => () => closeStructureView(), []);
  useDismissibleSurface({ enabled: isOpen, onDismiss: closeStructureView });
  return isOpen;
}
