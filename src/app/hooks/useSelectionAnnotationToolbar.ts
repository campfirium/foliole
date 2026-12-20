import { useEffect } from 'react';
import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import type { Node } from '../../features/nodes/model/nodeTypes';
import { hasWorkspaceRuntimeRepository } from '../../shared/platform/workspaceRuntimeRepository';
import { ensureWorkspaceNodeDocumentReady } from '../../store/workspaceNodePreparation';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';
import { getSelectionCommandPayload } from '../contextCommands';

import {
  getWholeImageExcerptTarget,
  resolveExistingExcerptNode
} from './existingExcerptTarget';
import {
  openPdfExcerptToolbar,
  openWholeImageExcerptToolbar,
  resolveSelectionToolbarPosition
} from './existingExcerptToolbarOpeners';
import {
  findPdfHighlightTargetAtPoint,
  getPdfHighlightTarget
} from './pdfExistingHighlightTarget';
import {
  clearActiveHighlightElements,
  createSelectionToolbarDeletionHandler,
  isEditorTarget
} from './selectionAnnotationToolbarLifecycle';
import { findTextAnchorAtPosition } from './selectionHighlightToggleSupport';
import type { EditorContextMenuState } from './useEditorContextCommandHelpers';

const ACTIVE_HIGHLIGHT_CLASS = 'cm-md-highlight-active';
const HIGHLIGHT_TARGET_SELECTOR = '.cm-md-highlight, .cm-md-highlight-overlap, .cm-md-cloze, .cm-md-anchor-overlap';

function getHighlightElement(target: EventTarget | null) {
  return target instanceof Element ? target.closest(HIGHLIGHT_TARGET_SELECTOR) : null;
}

function isAnnotationToolbarTarget(target: EventTarget | null) {
  return target instanceof Element && target.closest('[data-annotation-toolbar="true"]') !== null;
}

function isHighlightRangeHandleTarget(target: EventTarget | null) {
  return target instanceof Element && target.closest('[data-highlight-range-handle="true"]') !== null;
}

function isHighlightTarget(target: EventTarget | null) {
  return getHighlightElement(target) !== null;
}

function resolveHighlightClickPosition(
  editor: EditorAdapter | null,
  event: MouseEvent
) {
  const clickedPosition = editor?.getDocumentPositionAtClientPoint?.(event.clientX, event.clientY);
  if (clickedPosition !== null && clickedPosition !== undefined) {
    return clickedPosition;
  }
  return editor?.getSelection().from ?? null;
}

interface SelectionAnnotationToolbarArgs {
  activeNodeId: string | null;
  editorRef: MutableRefObject<EditorAdapter | null>;
  isTrashViewOpen: boolean;
  nodesById: Record<string, Node>;
  selectionToolbarEnabled?: boolean;
  setContextMenu: (value: EditorContextMenuState | null) => void;
  trashedNodeIds: string[];
}

type ToolbarPointerState = { current: boolean; wholeImageHandled: boolean };

function createAnnotationToolbarMouseDownHandler(args: SelectionAnnotationToolbarArgs, startedInToolbar: ToolbarPointerState) {
  return (event: MouseEvent | PointerEvent) => {
    startedInToolbar.wholeImageHandled = false;
    startedInToolbar.current = isAnnotationToolbarTarget(event.target);
    if (startedInToolbar.current || isHighlightRangeHandleTarget(event.target)) {
      return;
    }
    clearActiveHighlightElements();
    args.setContextMenu(null);
  };
}

function selectionReachesBeyondHighlight(
  payload: ReturnType<typeof getSelectionCommandPayload>,
  match: { locator?: { from: number; to: number } | null }
) {
  if (!payload) return false;
  if (payload.entries.length !== 1) return true;
  const selected = payload.entries[0]?.locator;
  const highlight = match.locator;
  if (!selected || !highlight) return false;
  return selected.from < highlight.from || selected.to > highlight.to;
}

function openExistingHighlightToolbar(
  args: SelectionAnnotationToolbarArgs,
  event: MouseEvent,
  payload: ReturnType<typeof getSelectionCommandPayload> = null
) {
  const position = isHighlightTarget(event.target)
    ? resolveHighlightClickPosition(args.editorRef.current, event)
    : null;
  const highlightMatch = position !== null
    ? findTextAnchorAtPosition(args.activeNodeId ?? '', args.nodesById, position, args.trashedNodeIds)
    : null;
  if (!highlightMatch) {
    return false;
  }
  // A drag that began outside this highlight is a new selection, not a click on the old note.
  if (selectionReachesBeyondHighlight(payload, highlightMatch)) {
    return false;
  }
  const node = args.nodesById[highlightMatch.nodeId];
  if (!node) return false;
  const toolbarPosition = resolveSelectionToolbarPosition(event, getHighlightElement(event.target));
  const highlightElement = getHighlightElement(event.target);
  const open = (openNode: typeof node) => {
    highlightElement?.classList.add(ACTIVE_HIGHLIGHT_CLASS);
    args.setContextMenu({
      canRunCommands: true,
      existingHighlight: resolveExistingExcerptNode(openNode, {
        canAdjustRange: Boolean(highlightMatch.canAdjustRange),
        locator: highlightMatch.locator,
        originalText: highlightMatch.originalText
      }),
      kind: 'selection',
      left: toolbarPosition.left,
      mode: 'existing-highlight-toolbar',
      notePanelLeft: toolbarPosition.notePanelLeft,
      notePanelTop: toolbarPosition.notePanelTop,
      payload: null,
      top: toolbarPosition.top
    });
  };
  if (isNodeDocumentLoaded(node) || !hasWorkspaceRuntimeRepository()) {
    open(node);
    return true;
  }
  // An older highlight's body may be trimmed from the renderer; load it so its note shows and saves.
  void ensureWorkspaceNodeDocumentReady(node.id, { keepWarm: true }).then(() => {
    const state = useWorkspaceStore.getState();
    const current = state.nodesById[node.id];
    if (state.activeNodeId === args.activeNodeId && current && isNodeDocumentLoaded(current)) open(current);
  });
  return true;
}

function hasPdfTextSelection(target: EventTarget | null) {
  const selection = window.getSelection();
  return target instanceof Element &&
    target.closest('[data-testid="pdf-document-surface"]') !== null &&
    Boolean(selection && !selection.isCollapsed && selection.rangeCount > 0);
}

function createAnnotationToolbarMouseUpHandler(args: SelectionAnnotationToolbarArgs, startedInToolbar: ToolbarPointerState) {
  return (event: MouseEvent) => {
    const cameFromToolbar = startedInToolbar.current;
    startedInToolbar.current = false;
    if (cameFromToolbar) return;
    if (!args.selectionToolbarEnabled || event.button !== 0 || args.isTrashViewOpen || !args.activeNodeId) {
      return;
    }
    if (isAnnotationToolbarTarget(event.target) || !isEditorTarget(event.target)) {
      if (hasPdfTextSelection(event.target)) {
        return;
      }
      const pdfTarget = getPdfHighlightTarget(event.target) ??
        findPdfHighlightTargetAtPoint(event.clientX, event.clientY);
      if (pdfTarget) {
        void openPdfExcerptToolbar(args, event, pdfTarget);
      }
      return;
    }
    const wholeImageTarget = getWholeImageExcerptTarget(event.target);
    if (wholeImageTarget && openWholeImageExcerptToolbar(args, event, wholeImageTarget)) {
      startedInToolbar.wholeImageHandled = true;
      return;
    }
    const payload = getSelectionCommandPayload(args.activeNodeId, args.editorRef.current);
    if (isHighlightTarget(event.target) && openExistingHighlightToolbar(args, event, payload)) {
      return;
    }
    if (!payload) {
      openExistingHighlightToolbar(args, event);
      return;
    }
    const position = resolveSelectionToolbarPosition(event);
    args.setContextMenu({
      canRunCommands: true,
      kind: 'selection',
      left: position.left,
      mode: 'annotation-toolbar',
      notePanelLeft: position.notePanelLeft,
      notePanelTop: position.notePanelTop,
      payload,
      top: position.top
    });
  };
}

function createWholeImageExcerptClickHandler(args: SelectionAnnotationToolbarArgs, pointerState: ToolbarPointerState) {
  return (event: MouseEvent) => {
    if (pointerState.wholeImageHandled) { pointerState.wholeImageHandled = false; return; }
    if (!args.selectionToolbarEnabled || event.button !== 0 || args.isTrashViewOpen || !args.activeNodeId) return;
    const target = getWholeImageExcerptTarget(event.target);
    if (!target) return;
    const surface = target.closest('.cm-md-image-surface');
    if (surface?.querySelector('.cm-md-image-cloze-actions:not([hidden])')) return;
    void openWholeImageExcerptToolbar(args, event, target);
  };
}

function createPdfHighlightKeyDownHandler(args: SelectionAnnotationToolbarArgs) {
  return (event: KeyboardEvent) => {
    if (!args.selectionToolbarEnabled || args.isTrashViewOpen || (event.key !== 'Enter' && event.key !== ' ')) {
      return;
    }
    const target = getPdfHighlightTarget(event.target);
    if (!target) {
      return;
    }
    const rect = target.getBoundingClientRect();
    const mouseEvent = new MouseEvent('mouseup', {
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2
    });
    const opened = openPdfExcerptToolbar(args, mouseEvent, target);
    if (opened instanceof Promise) {
      event.preventDefault();
      void opened;
    } else if (opened) {
      event.preventDefault();
    }
  };
}

export function useSelectionAnnotationToolbar(args: SelectionAnnotationToolbarArgs) {
  useEffect(() => {
    if (args.selectionToolbarEnabled === false) {
      args.setContextMenu(null);
    }
  }, [args.selectionToolbarEnabled, args.setContextMenu]);

  useEffect(() => {
    const startedInToolbar = { current: false, wholeImageHandled: false };
    const handleMouseDown = createAnnotationToolbarMouseDownHandler(args, startedInToolbar);
    const handleMouseUp = createAnnotationToolbarMouseUpHandler(args, startedInToolbar);
    const handleImageClick = createWholeImageExcerptClickHandler(args, startedInToolbar);
    const handleKeyDown = createPdfHighlightKeyDownHandler(args);
    const handleDeletion = createSelectionToolbarDeletionHandler(args);
    document.addEventListener('keydown', handleDeletion, true);
    document.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handleMouseDown, true);
    document.addEventListener('pointerdown', handleMouseDown, true);
    document.addEventListener('mouseup', handleMouseUp, true);
    document.addEventListener('click', handleImageClick, true);
    return () => {
      document.removeEventListener('keydown', handleDeletion, true);
      document.removeEventListener('mousedown', handleMouseDown, true);
      document.removeEventListener('pointerdown', handleMouseDown, true);
      document.removeEventListener('mouseup', handleMouseUp, true);
      document.removeEventListener('click', handleImageClick, true);
      document.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [args]);
}
