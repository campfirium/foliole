import { useEffect, useMemo, type MutableRefObject } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import type { EditorAdapter } from '../../../features/editor/adapters/EditorAdapter';
import { useAppearanceSettings } from '../../../features/settings/context/AppearanceSettingsProvider';
import { hasWorkspaceRuntimeRepository } from '../../../shared/platform/workspaceRuntimeRepository';
import { HighlightRangeHandles } from '../../../shared/ui/HighlightRangeHandles';
import { ensureWorkspaceNodeDocumentReady } from '../../../store/workspaceNodePreparation';
import { isNodeDocumentLoaded } from '../../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { useEditorContextCommands } from '../../hooks/useEditorContextCommands';
import { DocumentPanelContextMenu } from '../DocumentPanelContextMenu';
import { resolveAdjustableHighlight } from '../DocumentPanelSectionOverlays';

import { createFeedDraftNode, useFeedFirstAnnotation } from './feedFirstAnnotation';
import { useFeedTopicAnnotationActions } from './feedSelectionAnnotation';

const noop = () => undefined;

/**
 * Loads the bodies of a post's highlights, clozes and notes. A body that is not loaded would show
 * an empty note when its toolbar opens, and saving it would overwrite the saved excerpt.
 */
function useAnnotationBodiesLoaded(nodeId: string) {
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const pendingIds = useMemo(() => Object.values(nodesById)
    .filter((node) => node.parentNodeId === nodeId && node.anchorLink && !isNodeDocumentLoaded(node))
    .map((node) => node.id)
    .join('\n'), [nodeId, nodesById]);
  useEffect(() => {
    if (!pendingIds || !hasWorkspaceRuntimeRepository()) return;
    for (const id of pendingIds.split('\n')) void ensureWorkspaceNodeDocumentReady(id, { keepWarm: true });
  }, [pendingIds]);
}

function FeedAnnotationMenu({ commands, menu, onOpenNode }: {
  commands: ReturnType<typeof useEditorContextCommands>;
  menu: ReturnType<typeof useEditorContextCommands>['contextMenu'];
  onOpenNode: (nodeId: string) => void;
}) {
  return (
  <DocumentPanelContextMenu
    contextMenu={menu}
    onCloseContextMenu={commands.closeContextMenu}
    onConfigureFormatCleanup={noop}
    onCopyImage={noop}
    onCreateCloze={commands.handleCreateCloze}
    onCreateClozeFromPayload={commands.handleCreateClozeFromPayload}
    onCreateHighlight={commands.handleCreateHighlight}
    onCreateHighlightFromPayload={commands.handleCreateHighlightFromPayload}
    onCreateNote={commands.handleCreateNote}
    onCutImage={noop}
    onDeleteExistingHighlight={commands.handleDeleteExistingHighlight}
    onDeleteImage={noop}
    onExportImage={noop}
    onOpenExistingHighlight={() => {
      const target = menu?.existingHighlight?.nodeId;
      commands.closeContextMenu();
      if (target) onOpenNode(target);
    }}
    onRepairTable={noop}
  />
  );
}

/**
 * The selection toolbar over a post read from its library Topic. Feed owns it while open: a
 * highlight, cloze or note made here becomes a child of that Topic, and the library's active
 * document is left alone. Clicking an existing highlight edits its note, deletes it, drags its
 * range handles, or opens it in the library.
 *
 * A post not in the library yet (`draft`) shows its Feed text. Its first annotation saves the
 * text as the Topic, and the reader turns into that Topic with the annotation made on it.
 */
export function FeedAnnotationSurface({ draft = false, editorRef, item, nodeId, onOpenNode, readerBodyStart }: {
  draft?: boolean;
  editorRef: MutableRefObject<EditorAdapter | null>;
  item: FeedItemWithLibraryMatch;
  nodeId: string;
  onOpenNode: (nodeId: string) => void;
  /** Where the post text starts in the reader's own text, after its title and meta lines. */
  readerBodyStart: number;
}) {
  const { selectionToolbarEnabled } = useAppearanceSettings();
  const storeNodesById = useWorkspaceStore((state) => state.nodesById);
  const nodesById = useMemo(
    () => draft && !storeNodesById[nodeId] ? { ...storeNodesById, [nodeId]: createFeedDraftNode(item) } : storeNodesById,
    [draft, item, nodeId, storeNodesById]
  );
  const firstAnnotation = useFeedFirstAnnotation({ editorRef, item, onOpenNode, readerBodyStart });
  const trashedNodeIds = useWorkspaceStore((state) => state.trashedNodeIds);
  const store = useWorkspaceStore.getState();
  useAnnotationBodiesLoaded(nodeId);
  const commands = useEditorContextCommands({
    activeNodeId: nodeId,
    createChildNode: store.createChildNode,
    createHighlightNodeFromSelection: draft ? firstAnnotation(store.createHighlightNodeFromSelection, 3) : store.createHighlightNodeFromSelection,
    createQANodeFromSelection: draft ? firstAnnotation(store.createQANodeFromSelection, 4) : store.createQANodeFromSelection,
    deleteEditorAnnotationNodes: store.deleteEditorAnnotationNodes,
    deleteImageClozeRegion: noop,
    editorRef,
    // The reader is read-only: there is never a draft to save first.
    flushPendingEditorDraft: () => true,
    isTrashViewOpen: false,
    nodesById,
    onExitImmersiveMode: noop,
    // Making an annotation must not move the library; only the toolbar's Open button leaves Feed.
    onSelectNode: noop,
    selectionToolbarEnabled,
    trashedNodeIds,
    updateNodeContent: store.updateNodeContent
  });
  useFeedTopicAnnotationActions({
    editor: () => editorRef.current,
    run: (kind) => {
      if (kind === 'note') commands.handleOpenSelectionNote();
      else if (kind === 'cloze') commands.handleCreateCloze();
      else commands.handleCreateHighlight();
    }
  });
  const menu = commands.contextMenu;
  const visibleMenu = menu?.mode === 'annotation-toolbar' || menu?.mode === 'existing-highlight-toolbar' ? menu : null;
  return (
    <>
      <HighlightRangeHandles
        editor={editorRef.current}
        highlight={resolveAdjustableHighlight({ contextMenu: visibleMenu, nodesById })}
        onCommit={(highlightNodeId, range) => useWorkspaceStore.getState().updateHighlightAnchorRange?.(highlightNodeId, range) ?? false}
      />
      <FeedAnnotationMenu commands={commands} menu={visibleMenu} onOpenNode={onOpenNode} />
    </>
  );
}
