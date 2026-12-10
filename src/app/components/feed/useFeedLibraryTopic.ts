import { useEffect, useMemo, useRef, useState } from 'react';

import type { FeedItemWithLibraryMatch } from '../../../../lib/platform/nativeFeedContract';
import { collectDocumentTextAnchorDecorations } from '../../../features/editor/model/documentTextAnchorDecorations';
import { hasWorkspaceRuntimeRepository } from '../../../shared/platform/workspaceRuntimeRepository';
import { isNodeDocumentLoaded } from '../../../store/workspaceRendererBoundary';
import { useWorkspaceStore } from '../../../store/workspaceStore';
import { loadDesktopNodeDocument } from '../../hooks/desktopNodeDocumentLoad';
import { useDocumentPanelMarkerChildren } from '../useDocumentPanelMarkerChildren';

import { resolveFeedSaveButtonState } from './feedArticleActions';

/** The library Topic a post is read from in Feed: its own saved Topic, or the Readwise import of the same article. */
export function resolveFeedLibraryTopicId(item: FeedItemWithLibraryMatch) {
  const state = resolveFeedSaveButtonState(item);
  if (state === 'saved') return item.topicNodeId;
  if (state === 'in_library') return item.readwiseNodeId;
  return null;
}

export type FeedLibraryTopicView =
  | { kind: 'feed' }
  | { kind: 'loading'; nodeId: string }
  | {
    content: string;
    decorations: ReturnType<typeof collectDocumentTextAnchorDecorations>;
    hideTitleHeading: boolean;
    kind: 'topic';
    nodeId: string;
  };

/**
 * A saved post is read from its library Topic, with the Topic's highlights, clozes and notes.
 * The Topic body is loaded for the reader itself: Feed never changes the library's active Topic.
 * A post not in the library, or whose Topic cannot be read, keeps showing the Feed text.
 */
export function useFeedLibraryTopic(item: FeedItemWithLibraryMatch | null): FeedLibraryTopicView {
  const candidateId = item ? resolveFeedLibraryTopicId(item) : null;
  const node = useWorkspaceStore((state) => candidateId ? state.nodesById[candidateId] : undefined);
  const trashedNodeIds = useWorkspaceStore((state) => state.trashedNodeIds);
  const nodesById = useWorkspaceStore((state) => state.nodesById);
  const nodeId = node && !trashedNodeIds.includes(node.id) ? node.id : null;
  const loaded = Boolean(node && isNodeDocumentLoaded(node));
  const [failedId, setFailedId] = useState<string | null>(null);
  const failedRef = useRef(failedId);
  failedRef.current = failedId;

  useEffect(() => {
    if (!nodeId || loaded || failedRef.current === nodeId || !hasWorkspaceRuntimeRepository()) return;
    let cancelled = false;
    void loadDesktopNodeDocument(nodeId, { keepWarm: true }, () => !cancelled).then((document) => {
      if (!cancelled && !document) setFailedId(nodeId);
    });
    return () => {
      cancelled = true;
    };
  }, [loaded, nodeId]);

  const markerChildren = useDocumentPanelMarkerChildren(nodeId, nodesById);
  const content = loaded && node ? node.content : null;
  const decorations = useMemo(() => content === null ? [] : collectDocumentTextAnchorDecorations({
    activeNodeId: nodeId,
    nodesById: markerChildren,
    parentContent: content,
    trashedNodeIds
  }), [content, markerChildren, nodeId, trashedNodeIds]);

  if (!nodeId || (content === null && failedId === nodeId)) return { kind: 'feed' };
  if (content === null) return { kind: 'loading', nodeId };
  return { content, decorations, hideTitleHeading: Boolean(node?.hideTitleHeading), kind: 'topic', nodeId };
}
