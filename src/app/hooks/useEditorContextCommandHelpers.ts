import type { MouseEvent as ReactMouseEvent, MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { copyAttachmentImageToClipboard, exportAttachmentImage } from '../../shared/platform/attachmentImageActions';
import { resolveWebLookupTitle } from '../../shared/platform/webLookupEntries';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';
import type { WorkspaceEditorContextMenu } from '../components/WorkspaceLayout';
import {
  getSelectionCommandPayload,
  getSelectionCommandPayloadForRanges,
  normalizeContextMenuPosition,
  type SelectionCommandPayload
} from '../contextCommands';
import { resolveImageContextMenuState, type ImageContextMenuState } from '../editorImageContextMenu';

import { resolveEditorRepairTableEdit, selectionFromRepairPayload } from './editorRepairTableCommand';
import { refreshSelectionHighlight } from './selectionHighlightRefresh';
import { hasUnsavedAnnotationNote } from './unsavedAnnotationNote';
import { blurActiveKeyboardTarget } from './workspaceKeyboardTarget';

export interface SelectionContextMenuState extends WorkspaceEditorContextMenu {
  kind: 'selection';
  payload: SelectionCommandPayload | null;
}

export type EditorContextMenuState = ImageContextMenuState | SelectionContextMenuState;

export function createSelectionCommandRunner(
  args: {
    activeNodeId: string | null;
    contextMenu: Pick<SelectionContextMenuState, 'payload'> | null;
  },
  editorRef: MutableRefObject<EditorAdapter | null>,
  closeContextMenu: () => void
) {
  return (onApplied: (payload: SelectionCommandPayload) => void, anchorKind: 'highlight' | 'cloze') => {
    void anchorKind;
    const livePayload = args.activeNodeId ? getSelectionCommandPayload(args.activeNodeId, editorRef.current) : null;
    const payload = args.contextMenu?.payload ?? livePayload;
    // A command for text selected after the note was opened must not act on the note's text or drop the note.
    const isAnotherSelection = livePayload?.entries[0]?.locator.from !== args.contextMenu?.payload?.entries[0]?.locator.from;
    if (livePayload && isAnotherSelection && hasUnsavedAnnotationNote()) return;
    if (!payload || !editorRef.current || payload.entries.length === 0) {
      return;
    }
    onApplied(payload);
    blurActiveKeyboardTarget();
    closeContextMenu();
  };
}

export function createHandleEditorContextMenu(args: {
  activeNode?: Node;
  activeNodeId: string | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
  getPreservedSelectionPayload?: () => SelectionCommandPayload | null;
  isTrashViewOpen: boolean;
  nodesById: Record<string, Node>;
  setContextMenu: (value: EditorContextMenuState | null) => void;
}) {
  return (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (args.isTrashViewOpen || !args.activeNodeId || !args.activeNode || hasUnsavedAnnotationNote()) {
      return;
    }

    const position = normalizeContextMenuPosition(event.clientX, event.clientY);
    const editorContent = args.editorRef.current?.getContent() ?? null;
    const livePayload = getSelectionCommandPayload(args.activeNodeId, args.editorRef.current);
    const commandPayload = livePayload ?? args.getPreservedSelectionPayload?.() ?? null;
    const clickPosition = args.editorRef.current?.getDocumentPositionAtClientPoint?.(event.clientX, event.clientY) ?? null;
    const repairSelection = selectionFromRepairPayload(commandPayload) ?? (clickPosition === null ? null : { from: clickPosition, to: clickPosition });
    const tableRepairSelection = repairSelection ? resolveEditorRepairTableEdit(args.editorRef.current, repairSelection) : null;
    const imageContextMenu = resolveImageContextMenuState(event, position);
    if (imageContextMenu) {
      const fallbackPayload = getSelectionCommandPayloadForRanges(
        args.activeNodeId,
        args.editorRef.current,
        [imageContextMenu.imageRange]
      );
      args.setContextMenu({
        ...imageContextMenu,
        canRunCommands: Boolean(fallbackPayload),
        payload: canCreateSelectionAnnotation(args.activeNode) ? fallbackPayload : null
      });
      return;
    }

    args.setContextMenu({
      canRunCommands: !!commandPayload,
      kind: 'selection',
      left: position.left,
      mode: 'context-menu',
      payload: commandPayload,
      repairTableAvailable: Boolean(tableRepairSelection),
      tableRepairSelection: tableRepairSelection ? repairSelection : null,
      top: position.top,
      webLookupDocumentText: editorContent,
      webLookupPayload: livePayload,
      webLookupTitle: resolveWebLookupTitle(args.activeNodeId, args.nodesById)
    });
    refreshSelectionHighlight(args.editorRef.current);
  };
}

export function createSyncActiveNodeContentFromEditor(
  activeNodeId: string | null,
  editorRef: MutableRefObject<EditorAdapter | null>,
  updateNodeContent: (nodeId: string, content: string) => Promise<boolean>
) {
  return () => {
    if (!activeNodeId || !editorRef.current) {
      return;
    }
    updateNodeContent(activeNodeId, editorRef.current.getContent());
  };
}

function createRemoveImageSource(
  contextMenu: EditorContextMenuState | null,
  editorRef: MutableRefObject<EditorAdapter | null>,
  syncActiveNodeContentFromEditor: () => void
) {
  return () => {
    if (contextMenu?.kind !== 'image' || !editorRef.current) {
      return;
    }
    editorRef.current.replaceRange(contextMenu.imageRange.from, contextMenu.imageRange.to, '');
    syncActiveNodeContentFromEditor();
  };
}

function createHandleCopyImage(
  contextMenu: EditorContextMenuState | null,
  closeContextMenu: () => void
) {
  return async () => {
    if (contextMenu?.kind !== 'image') {
      return;
    }
    await copyAttachmentImageToClipboard(contextMenu.imageStorageKey);
    closeContextMenu();
  };
}

function createHandleCutImage(
  contextMenu: EditorContextMenuState | null,
  closeContextMenu: () => void,
  removeImageSource: () => void
) {
  return async () => {
    if (contextMenu?.kind !== 'image') {
      return;
    }
    const result = await copyAttachmentImageToClipboard(contextMenu.imageStorageKey);
    if (result?.status !== 'copied') {
      closeContextMenu();
      return;
    }
    removeImageSource();
    closeContextMenu();
  };
}

function createHandleExportImage(
  contextMenu: EditorContextMenuState | null,
  closeContextMenu: () => void,
  nodeId: string | null
) {
  return async () => {
    if (contextMenu?.kind !== 'image') {
      return;
    }
    await exportAttachmentImage(contextMenu.imageStorageKey, nodeId ?? undefined);
    closeContextMenu();
  };
}

export function createImageCommandHandlers(args: {
  closeContextMenu: () => void;
  nodeId: string | null;
  contextMenu: EditorContextMenuState | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
  syncActiveNodeContentFromEditor: () => void;
}) {
  const removeImageSource = createRemoveImageSource(
    args.contextMenu,
    args.editorRef,
    args.syncActiveNodeContentFromEditor
  );

  return {
    handleCopyImage: createHandleCopyImage(args.contextMenu, args.closeContextMenu),
    handleCutImage: createHandleCutImage(args.contextMenu, args.closeContextMenu, removeImageSource),
    handleDeleteImage: () => (removeImageSource(), args.closeContextMenu()),
    handleExportImage: createHandleExportImage(args.contextMenu, args.closeContextMenu, args.nodeId)
  };
}
