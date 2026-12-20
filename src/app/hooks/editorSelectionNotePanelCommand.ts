import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { requestImageExcerptRegionSelection } from '../../features/editor/model/imageExcerptRegionSelection';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { hasWorkspaceRuntimeRepository } from '../../shared/platform/workspaceRuntimeRepository';
import { ensureWorkspaceNodeDocumentReady } from '../../store/workspaceNodePreparation';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { getSelectionCommandPayload } from '../contextCommands';

import { resolveExistingExcerptNode } from './existingExcerptTarget';
import { findExactLocatorHighlight, findPayloadEntryLocator } from './selectionHighlightToggleSupport';
import type { EditorContextMenuState } from './useEditorContextCommandHelpers';

function resolveKeyboardToolbarPosition() {
  const range = window.getSelection()?.rangeCount ? window.getSelection()?.getRangeAt(0) : null;
  const selectionRect = range?.getBoundingClientRect();
  // Reading mode marks a paragraph without a DOM selection, so anchor on the marked line.
  const rect = selectionRect && selectionRect.width > 0 && selectionRect.height > 0
    ? selectionRect
    : document.querySelector('.cm-paragraph-marker-line')?.getBoundingClientRect();
  const anchorLeft = rect && rect.width > 0 ? rect.left + rect.width / 2 : window.innerWidth / 2;
  const anchorTop = rect && rect.height > 0 ? rect.top : window.innerHeight / 3;
  const toolbarWidth = 150;
  const notePanelWidth = 240;
  return {
    left: Math.max(8, Math.min(anchorLeft - 22, window.innerWidth - toolbarWidth - 8)),
    notePanelLeft: Math.max(8, Math.min(anchorLeft - notePanelWidth / 2, window.innerWidth - notePanelWidth - 8)),
    notePanelTop: Math.max(8, (rect?.bottom ?? anchorTop) + 8),
    top: Math.max(8, anchorTop - 46)
  };
}

export function createOpenSelectionNotePanel(args: {
  activeNodeId: string | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
  nodesById: Record<string, Node>;
  setContextMenu: (value: EditorContextMenuState | null) => void;
  trashedNodeIds: string[];
}) {
  return () => {
    if (!args.activeNodeId) {
      return;
    }
    const payload = getSelectionCommandPayload(args.activeNodeId, args.editorRef.current);
    if (!payload) {
      requestImageExcerptRegionSelection(args.activeNodeId);
      return;
    }
    const menu = {
      ...resolveKeyboardToolbarPosition(),
      canRunCommands: true,
      initialNoteOpen: true,
      kind: 'selection' as const
    };
    const locator = findPayloadEntryLocator(payload);
    const match = locator
      ? findExactLocatorHighlight(args.activeNodeId, args.nodesById, locator, args.trashedNodeIds)
      : null;
    const highlight = match ? args.nodesById[match.nodeId] : undefined;
    // A passage that is already highlighted gets its comment on that highlight.
    if (match && highlight) {
      const open = (openNode: Node) => args.setContextMenu({
        ...menu,
        existingHighlight: resolveExistingExcerptNode(openNode, {
          canAdjustRange: Boolean(match.canAdjustRange),
          locator: match.locator,
          originalText: match.originalText
        }),
        mode: 'existing-highlight-toolbar',
        payload: null
      });
      if (isNodeDocumentLoaded(highlight) || !hasWorkspaceRuntimeRepository()) {
        open(highlight);
        return;
      }
      // An older highlight's body may be trimmed from the renderer; load it so its note shows and saves.
      void ensureWorkspaceNodeDocumentReady(highlight.id, { keepWarm: true }).then(() => {
        const state = useWorkspaceStore.getState();
        const current = state.nodesById[highlight.id];
        if (state.activeNodeId === args.activeNodeId && current && isNodeDocumentLoaded(current)) open(current);
      });
      return;
    }
    args.setContextMenu({ ...menu, mode: 'annotation-toolbar', payload });
  };
}
