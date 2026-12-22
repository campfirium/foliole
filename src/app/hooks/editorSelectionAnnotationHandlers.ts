import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';
import type { SelectionCommandPayload } from '../contextCommands';

import type { createSelectionHandlers } from './editorSelectionCommandActions';
import { createOpenSelectionNotePanel } from './editorSelectionNotePanelCommand';
import {
  createToggleSelectionHighlightFromPayloadHandler
} from './selectionHighlightToggle';
import { hasStartedAnnotationNote } from './startedAnnotationNote';
import type { EditorContextMenuState } from './useEditorContextCommandHelpers';

export function createSelectionAnnotationHandlers(args: {
  activeNodeId: string | null;
  deleteEditorAnnotationNodes: (nodeIds: string[]) => void;
  editorRef: MutableRefObject<EditorAdapter | null>;
  flushPendingEditorDraft: () => boolean;
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
  selectionHandlers: ReturnType<typeof createSelectionHandlers>;
  setContextMenu: (value: EditorContextMenuState | null) => void;
  trashedNodeIds: string[];
  syncActiveNodeContentFromEditor: () => void;
  updateNodeContent: (nodeId: string, content: string) => Promise<boolean>;
}) {
  const handleToggleSelectionHighlightFromPayload = createToggleSelectionHighlightFromPayloadHandler({
    activeNodeId: args.activeNodeId,
    createHighlightFromPayload: args.selectionHandlers.handleCreateHighlightFromPayload,
    deleteEditorAnnotationNodes: args.deleteEditorAnnotationNodes,
    editorRef: args.editorRef,
    flushPendingEditorDraft: args.flushPendingEditorDraft,
    nodesById: args.nodesById,
    syncActiveNodeContentFromEditor: args.syncActiveNodeContentFromEditor,
    trashedNodeIds: args.trashedNodeIds
  });
  return {
    handleOpenSelectionNote: () => !hasStartedAnnotationNote() && canCreateSelectionAnnotation(args.activeNodeId ? args.nodesById[args.activeNodeId] : null) && createOpenSelectionNotePanel({
      activeNodeId: args.activeNodeId,
      editorRef: args.editorRef,
      nodesById: args.nodesById,
      setContextMenu: args.setContextMenu,
      trashedNodeIds: args.trashedNodeIds
    })(),
    handleToggleSelectionHighlightFromPayload(payload: SelectionCommandPayload) {
      if (!hasStartedAnnotationNote()) return handleToggleSelectionHighlightFromPayload(payload);
      args.setContextMenu(null);
      return null;
    }
  };
}
