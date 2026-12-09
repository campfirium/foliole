import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { useEditorContextCommands } from '../../hooks/useEditorContextCommands';
import { DocumentPanelContextMenu } from '../DocumentPanelContextMenu';

const noop = () => undefined;

/**
 * The selection toolbar over a post read from its library Topic. Feed owns it while open: a
 * highlight, cloze or note made here becomes a child of that Topic, and the library's active
 * document is left alone. Only new annotations are offered; existing ones are opened elsewhere.
 */
export function FeedAnnotationSurface({ editorRef, nodeId }: {
  editorRef: MutableRefObject<EditorAdapter | null>;
  nodeId: string;
}) {
  const { selectionToolbarEnabled } = useAppearanceSettings();
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const trashedNodeIds = useWorkspaceStore((state) => state.trashedNodeIds);
  const store = useWorkspaceStore.getState();
  const commands = useEditorContextCommands({
    activeNodeId: nodeId,
    createChildNode: store.createChildNode,
    createHighlightNodeFromSelection: store.createHighlightNodeFromSelection,
    createQANodeFromSelection: store.createQANodeFromSelection,
    deleteEditorAnnotationNodes: store.deleteEditorAnnotationNodes,
    deleteImageClozeRegion: noop,
    editorRef,
    // The reader is read-only: there is never a draft to save first.
    flushPendingEditorDraft: () => true,
    isTrashViewOpen: false,
    nodesById,
    onExitImmersiveMode: noop,
    onSelectNode: noop,
    selectionToolbarEnabled,
    trashedNodeIds,
    updateNodeContent: async () => false
  });
  const menu = commands.contextMenu;
  return (
    <DocumentPanelContextMenu
      contextMenu={menu?.mode === 'annotation-toolbar' ? menu : null}
      onCloseContextMenu={commands.closeContextMenu}
      onConfigureFormatCleanup={noop}
      onCopyImage={noop}
      onCreateCloze={commands.handleCreateCloze}
      onCreateClozeFromPayload={commands.handleCreateClozeFromPayload}
      onCreateHighlight={commands.handleCreateHighlight}
      onCreateHighlightFromPayload={commands.handleCreateHighlightFromPayload}
      onCreateNote={commands.handleCreateNote}
      onCutImage={noop}
      onDeleteExistingHighlight={noop}
      onDeleteImage={noop}
      onExportImage={noop}
      onOpenExistingHighlight={noop}
      onRepairTable={noop}
    />
  );
}
