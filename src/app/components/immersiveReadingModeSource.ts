import type { ImmersiveReadingModeSource } from './immersiveReadingModeTypes';
import type { WorkspaceLayoutProps } from './workspaceLayoutGroupedProps';

export function selectImmersiveReadingModeSource(props: WorkspaceLayoutProps): ImmersiveReadingModeSource {
  return {
    activeNodeId: props.navigation.activeNodeId,
    beginApplyingReadingPosition: props.readingPosition.beginApplyingReadingPosition,
    completeApplyingReadingPosition: props.readingPosition.completeApplyingReadingPosition,
    editorAdapterRef: props.document.editorAdapterRef,
    editorNodeViewState: props.document.editorNodeViewState,
    getReadingPositionSelection: props.readingPosition.getReadingPositionSelection,
    getReadingPositionSyncState: props.readingPosition.getReadingPositionSyncState,
    isImmersiveMode: props.layoutChrome.isImmersiveMode,
    isStudyMode: props.review.isStudyMode,
    nodesById: props.nodeList.nodesById,
    onExitImmersiveMode: props.layoutChrome.onExitImmersiveMode,
    onOpenSelectionNote: props.editorCommands.onOpenSelectionNote,
    onToggleImmersiveMode: props.layoutChrome.onToggleImmersiveMode,
    onToggleSelectionHighlight: props.editorCommands.onToggleSelectionHighlight,
    setReadingPositionSelection: props.readingPosition.setReadingPositionSelection,
    trashedNodeIds: props.trash.trashedNodeIds
  };
}
