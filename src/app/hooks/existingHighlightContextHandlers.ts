import type { Node } from '../../features/nodes/model/nodeTypes';

import type { createSelectionHandlers } from './editorSelectionCommandActions';
import type { EditorContextMenuState } from './useEditorContextCommandHelpers';

interface ExistingHighlightHandlerArgs {
  closeContextMenu: () => void;
  contextMenu: EditorContextMenuState | null;
  deleteEditorAnnotationNodes: (nodeIds: string[]) => void;
  flushPendingEditorDraft: () => boolean;
  nodesById: Record<string, Node>;
  onSelectNode: (nodeId: string) => void;
  selectionHandlers: ReturnType<typeof createSelectionHandlers>;
}

export function createExistingHighlightHandlers(args: ExistingHighlightHandlerArgs) {
  const existingHighlight = args.contextMenu?.kind === 'selection' ? args.contextMenu.existingHighlight : null;
  return {
    handleCreateNote(note: string) {
      const payload = args.contextMenu?.kind === 'selection' ? args.contextMenu.payload : null;
      return payload ? args.selectionHandlers.handleSaveNoteFromPayload(payload, note) : null;
    },
    handleDeleteExistingHighlight() {
      if (!existingHighlight) {
        return;
      }
      args.flushPendingEditorDraft();
      args.deleteEditorAnnotationNodes([existingHighlight.nodeId]);
      args.closeContextMenu();
    },
    handleOpenExistingHighlight() {
      if (!existingHighlight || !args.nodesById[existingHighlight.nodeId]) {
        return;
      }
      args.onSelectNode(existingHighlight.nodeId);
      args.closeContextMenu();
    }
  };
}
