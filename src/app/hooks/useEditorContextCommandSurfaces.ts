import { definedProps } from '../../shared/lib/definedProps';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';
import { useStructureViewOpen } from '../components/structure-view/structureViewStore';

import type { EditorContextMenuState } from './useEditorContextCommandHelpers';
import type { UseEditorContextCommandsParams } from './useEditorContextCommands';
import { useFormulaClozeEventBridge } from './useFormulaClozeEventBridge';
import { useImageClozeEventBridge } from './useImageClozeEventBridge';
import { useSelectionAnnotationToolbar } from './useSelectionAnnotationToolbar';

export function useEditorContextCommandSurfaces(
  args: UseEditorContextCommandsParams,
  setContextMenu: (value: EditorContextMenuState | null) => void
) {
  const canAnnotate = canCreateSelectionAnnotation(args.activeNodeId ? args.nodesById[args.activeNodeId] : null);
  // Marks are not shown in Structure View, so nothing there should make or open one.
  const isWriting = useStructureViewOpen();
  const createFormulaClozeNode = canAnnotate ? args.createFormulaClozeNode ?? (async () => null) : async () => null;
  const createImageClozeNodes = canAnnotate ? args.createImageClozeNodes ?? (async () => []) : async () => [];
  useSelectionAnnotationToolbar({
    activeNodeId: args.activeNodeId,
    editorRef: args.editorRef,
    isTrashViewOpen: args.isTrashViewOpen,
    nodesById: args.nodesById,
    selectionToolbarEnabled: canAnnotate && !isWriting && (args.selectionToolbarEnabled ?? true),
    setContextMenu,
    trashedNodeIds: args.trashedNodeIds
  });
  useFormulaClozeEventBridge({
    activeNodeId: args.activeNodeId,
    createFormulaClozeNode,
    editorRef: args.editorRef,
    flushPendingEditorDraft: args.flushPendingEditorDraft,
    ...definedProps({ activeNode: args.activeNode })
  });
  useImageClozeEventBridge({
    activeNodeId: args.activeNodeId,
    createImageClozeNodes,
    deleteImageClozeRegion: args.deleteImageClozeRegion,
    editorRef: args.editorRef,
    flushPendingEditorDraft: args.flushPendingEditorDraft,
    nodesById: args.nodesById,
    ...definedProps({ activeNode: args.activeNode })
  });
}
