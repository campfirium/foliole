import type { ReactNode } from 'react';

import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { MarkdownTableHighlightHostContext, type MarkdownTableHighlightHost } from '../../features/editor/components/markdownTableHighlightHost';
import { canCreateSelectionAnnotation } from '../../shared/selectionAnnotationEligibility';
import { getSelectionCommandPayloadForContentRanges } from '../../shared/selectionCommandPayload';
import { useWorkspaceStore } from '../../store/workspaceStore';

import type { DocumentPanelSectionProps } from './documentPanelSectionTypes';

export function DocumentPanelTableHighlightHost({ children, editorAdapter, props }: {
  children: ReactNode;
  editorAdapter: EditorAdapter | null;
  props: DocumentPanelSectionProps;
}) {
  const deleteAnnotations = useWorkspaceStore((state) => state.deleteEditorAnnotationNodes);
  const nodeId = props.editorNodeId;
  const create = props.onCreateHighlightFromPayload;
  const node = nodeId && nodeId === props.activeNodeId ? props.nodesById[nodeId] : null;
  const host: MarkdownTableHighlightHost | null = nodeId && create && editorAdapter && !props.isTrashViewOpen &&
    canCreateSelectionAnnotation(node) ? {
    createHighlight: async (range, content) => {
      const payload = getSelectionCommandPayloadForContentRanges(nodeId, content, [range]);
      if (!payload) return false;
      create(payload);
      return true;
    },
    nodeId,
    removeHighlight: async (highlightNodeId) => {
      deleteAnnotations([highlightNodeId]);
      return true;
    }
  } : null;
  return <MarkdownTableHighlightHostContext.Provider value={host}>{children}</MarkdownTableHighlightHostContext.Provider>;
}
