import { useEffect, useRef, useState, type MutableRefObject } from 'react';

import { requestNodeListDelete } from '../../features/nodes/components/nodeListDeleteAction';
import { isProtectedRootNode } from '../../features/nodes/model/specialNodes';
import { onWindowEscape, onWindowKeydown } from '../../shared/platform/keyboard';
import { useFeedViewOpen } from '../components/feed/feedViewStore';

import type { useWorkspaceControllerState, useWorkspaceSelectors } from './appControllerState';
import { blurActiveKeyboardTarget, isEditableKeyboardTarget } from './workspaceKeyboardTarget';

export function useCurrentNodeKeyboardShortcuts(args: {
  controller: ReturnType<typeof useWorkspaceControllerState>;
  isStudyMode: boolean;
  ws: ReturnType<typeof useWorkspaceSelectors>;
}) {
  const isFeedViewOpen = useFeedViewOpen();
  const editingDisabled = isCurrentNodeEditingDisabled(args, isFeedViewOpen);
  const transientSurfaceOpen = isCurrentNodeTransientSurfaceOpen(args.controller);
  const shortcutsBlocked = isCurrentNodeKeyboardBlocked(args, isFeedViewOpen);
  const editingContextRef = useRef(false);
  const [isEditing, setIsEditing] = useCurrentNodeEditingState(editingDisabled, editingContextRef);
  useCurrentNodeEditingEscape(editingDisabled, transientSurfaceOpen, editingContextRef, setIsEditing);
  useCurrentNodeDeleteShortcut(args, shortcutsBlocked, isEditing);
}

function isCurrentNodeEditingDisabled(
  args: {
    controller: ReturnType<typeof useWorkspaceControllerState>;
    isStudyMode: boolean;
    ws: ReturnType<typeof useWorkspaceSelectors>;
  },
  isFeedViewOpen: boolean
) {
  const runtime = args.controller.runtime;
  return (
    args.isStudyMode ||
    isFeedViewOpen ||
    runtime.isViewingTrashNode ||
    args.controller.trash.isTrashViewOpen ||
    args.controller.virtualView.isVirtualViewOpen ||
    args.controller.externalView.isExternalViewOpen ||
    !args.ws.activeNodeId
  );
}

function isCurrentNodeKeyboardBlocked(
  args: {
    controller: ReturnType<typeof useWorkspaceControllerState>;
    isStudyMode: boolean;
    ws: ReturnType<typeof useWorkspaceSelectors>;
  },
  isFeedViewOpen: boolean
) {
  return (
    isCurrentNodeEditingDisabled(args, isFeedViewOpen) ||
    isCurrentNodeTransientSurfaceOpen(args.controller)
  );
}

function isCurrentNodeTransientSurfaceOpen(controller: ReturnType<typeof useWorkspaceControllerState>) {
  const runtime = controller.runtime;
  return (
    Boolean(controller.editorCtx.contextMenu) ||
    runtime.isCommandPaletteOpen ||
    runtime.isSearchPaletteOpen ||
    runtime.isSettingsOpen ||
    runtime.isGoToNodePaletteOpen ||
    runtime.isMaterialHistoryOpen ||
    runtime.isMoveToNodePaletteOpen
  );
}

function useCurrentNodeEditingState(blocked: boolean, editingContextRef: MutableRefObject<boolean>) {
  const [isEditing, setIsEditing] = useState(false);
  useEffect(() => {
    if (blocked) {
      editingContextRef.current = false;
      setIsEditing(false);
      return;
    }
    const syncEditingState = (target: EventTarget | null) => {
      if (target instanceof HTMLElement && target.closest('[role="dialog"]')) {
        return;
      }
      const nextIsEditing = isEditableKeyboardTarget(target);
      editingContextRef.current = nextIsEditing;
      setIsEditing(nextIsEditing);
    };
    syncEditingState(document.activeElement);
    const handleFocusIn = (event: FocusEvent) => syncEditingState(event.target);
    const handleFocus = (event: FocusEvent) => syncEditingState(event.target);
    const handleFocusOut = (event: FocusEvent) => {
      if (event.type === 'focusout') syncEditingState(event.relatedTarget);
      window.setTimeout(() => syncEditingState(document.activeElement), 0);
    };
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('focus', handleFocus, true);
    window.addEventListener('focusout', handleFocusOut);
    window.addEventListener('blur', handleFocusOut, true);
    return () => {
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('focus', handleFocus, true);
      window.removeEventListener('focusout', handleFocusOut);
      window.removeEventListener('blur', handleFocusOut, true);
    };
  }, [blocked, editingContextRef]);
  return [isEditing, setIsEditing] as const;
}

function useCurrentNodeEditingEscape(
  blocked: boolean,
  transientSurfaceOpen: boolean,
  editingContextRef: MutableRefObject<boolean>,
  setIsEditing: (value: boolean) => void
) {
  useEffect(() => {
    if (blocked) {
      return undefined;
    }
    const exitEditing = () => {
      blurActiveKeyboardTarget();
      editingContextRef.current = false;
      setIsEditing(false);
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (transientSurfaceOpen || document.querySelector('[role="dialog"]')) return false;
      if (!editingContextRef.current && !isEditableKeyboardTarget(document.activeElement)) return false;
      exitEditing();
    };
    const unlistenEscape = onWindowEscape(handleEscape);
    return unlistenEscape;
  }, [blocked, editingContextRef, setIsEditing, transientSurfaceOpen]);
}

function useCurrentNodeDeleteShortcut(
  args: {
    controller: ReturnType<typeof useWorkspaceControllerState>;
    ws: ReturnType<typeof useWorkspaceSelectors>;
  },
  blocked: boolean,
  isEditing: boolean
) {
  useEffect(() => {
    if (blocked) {
      return undefined;
    }
    return onWindowKeydown((event) => {
      if (!isCurrentNodeDeleteEvent(event) || isEditing || isEditableKeyboardTarget(event.target) || isEditableKeyboardTarget(document.activeElement)) {
        return;
      }
      const nodeId = args.ws.activeNodeId;
      const node = nodeId ? args.ws.nodesById[nodeId] : null;
      if (!nodeId || !node || isProtectedRootNode(node)) {
        return;
      }
      event.preventDefault();
      requestNodeListDelete({
        continueInItemColumn: true,
        deleteNodes: (_nodeIds, continuation) => {
          if (continuation) args.ws.deleteNode(nodeId, continuation);
          else args.ws.deleteNode(nodeId);
        },
        nodeIds: [nodeId],
        visibleNodeIds: [nodeId]
      });
    });
  }, [args.ws, blocked, isEditing]);
}

function isCurrentNodeDeleteEvent(event: KeyboardEvent) {
  return (
    event.key === 'Delete' &&
    !event.defaultPrevented &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.shiftKey &&
    !event.isComposing &&
    !event.repeat
  );
}
