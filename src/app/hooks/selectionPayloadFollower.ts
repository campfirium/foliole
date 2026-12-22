import { useEffect } from 'react';
import type { MutableRefObject } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { remapSelectionCommandPayload } from '../../shared/selectionCommandPayload';
import { isNodeDocumentLoaded } from '../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../store/workspaceStore';
import type { SelectionCommandPayload } from '../contextCommands';

interface FollowedSelection {
  content: string;
  current: SelectionCommandPayload;
  storedContent: string | undefined;
}

const followedSelections = new WeakMap<SelectionCommandPayload, FollowedSelection>();

function readStoredContent(nodeId: string) {
  const node = useWorkspaceStore.getState().nodesById[nodeId];
  return node && isNodeDocumentLoaded(node) ? node.content : undefined;
}

function followStoredContent(selection: FollowedSelection) {
  const storedContent = readStoredContent(selection.current.parentNodeId);
  // The text on screen can be ahead of the stored text until the first save after the selection.
  if (storedContent === undefined || storedContent === selection.storedContent) return;
  selection.storedContent = storedContent;
  if (storedContent === selection.content) return;
  selection.current = remapSelectionCommandPayload(selection.current, selection.content, storedContent);
  selection.content = storedContent;
}

/** The same selection at its place in the current text; call after pending edits are flushed. */
export function resolveFollowedSelection(payload: SelectionCommandPayload) {
  const selection = followedSelections.get(payload);
  if (!selection) return payload;
  followStoredContent(selection);
  return selection.current;
}

/** Moves an open selection along with edits made while its toolbar or note stays open. */
export function useFollowedSelection(payload: SelectionCommandPayload | null, editorRef: MutableRefObject<EditorAdapter | null>) {
  useEffect(() => {
    if (!payload) return undefined;
    const content = editorRef.current?.getContent();
    if (content === undefined && !followedSelections.has(payload)) return undefined;
    const selection = followedSelections.get(payload) ?? {
      content: content!,
      current: payload,
      storedContent: readStoredContent(payload.parentNodeId)
    };
    followedSelections.set(payload, selection);
    followStoredContent(selection);
    return useWorkspaceStore.subscribe(() => followStoredContent(selection));
  }, [editorRef, payload]);
}
