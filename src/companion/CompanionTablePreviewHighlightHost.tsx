import { useMemo, useRef, type ReactNode } from 'react';

import { MarkdownTableHighlightHostContext, type MarkdownTableHighlightHost } from '../features/editor/components/markdownTableHighlightHost';
import { getSelectionCommandPayloadForContentRanges } from '../shared/selectionCommandPayload';

import type { ImmersiveReadableArticleProps } from './CompanionReadableArticleSurface';
import { CompanionSelectionRefreshError } from './companionSelectionRefreshError';
import { createPendingAnnotationActions, type useCompanionPendingReadableArticle } from './useCompanionPendingReadableArticle';

// A saved change whose page refresh failed is still saved.
async function wasSaved(save: () => Promise<string | null> | string | null) {
  try {
    return Boolean(await save());
  } catch (error) {
    if (error instanceof CompanionSelectionRefreshError) return true;
    throw error;
  }
}

export function CompanionTablePreviewHighlightHost({ articleProps: props, children, pending }: {
  articleProps: ImmersiveReadableArticleProps;
  children: ReactNode;
  pending: ReturnType<typeof useCompanionPendingReadableArticle>;
}) {
  const { createSelectionAnnotation, deleteExistingHighlight } = createPendingAnnotationActions(props, pending);
  const nodeId = props.readableArticle.nodeId;
  const available = Boolean(props.onCreateSelectionAnnotation && props.onDeleteExistingHighlight);
  const latest = useRef({ createSelectionAnnotation, deleteExistingHighlight });
  latest.current = { createSelectionAnnotation, deleteExistingHighlight };
  const host = useMemo<MarkdownTableHighlightHost | null>(() => available ? {
    createHighlight: async (range, content) => {
      const payload = getSelectionCommandPayloadForContentRanges(nodeId, content, [range]);
      return payload ? wasSaved(() => latest.current.createSelectionAnnotation('highlight', payload)) : false;
    },
    nodeId,
    removeHighlight: (highlightNodeId) => wasSaved(() => latest.current.deleteExistingHighlight(highlightNodeId))
  } : null, [available, nodeId]);
  return <MarkdownTableHighlightHostContext.Provider value={host}>{children}</MarkdownTableHighlightHostContext.Provider>;
}
