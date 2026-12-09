import { createContext, useContext, useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import { MarkdownTableSelectionLayerContext, type MarkdownTableSelectionLayerProps } from '../features/editor/components/markdownTableSelectionLayer';
import { canCreateSelectionAnnotation } from '../shared/selectionAnnotationEligibility';
import { HighlightRangeHandleContainerContext } from '../shared/ui/highlightRangeHandleContainer';

import { CompanionArticleSelectionLayer } from './CompanionArticleSelectionLayer';
import type { ImmersiveReadableArticleProps } from './CompanionReadableArticleSurface';
import { useCompanionToolbarAppearance } from './companionSelectionToolbarPreference';
import type { useCompanionPendingReadableArticle } from './useCompanionPendingReadableArticle';
import { useCompanionSelectionAnnotationToolbar } from './useCompanionSelectionAnnotationToolbar';

interface PreviewArticle {
  articleProps: ImmersiveReadableArticleProps;
  canCreateAnnotation: boolean;
  pending: ReturnType<typeof useCompanionPendingReadableArticle>;
}

const PreviewArticleContext = createContext<PreviewArticle | null>(null);

function usePreviewToolbar(article: PreviewArticle, preview: MarkdownTableSelectionLayerProps) {
  const toolbar = useCompanionSelectionAnnotationToolbar({
    canCreateAnnotation: article.canCreateAnnotation,
    nodeId: article.articleProps.readableArticle.nodeId,
    // The empty space around a small table dismisses like the empty space around article text.
    readingSurface: preview.scrollSurface,
    snapshot: article.articleProps.snapshot
  });
  const { adapter, dismissRef, surface } = preview;
  const { handleEditorReady, openSelectionToolbar } = toolbar;
  useEffect(() => handleEditorReady(adapter), [adapter, handleEditorReady]);
  useEffect(() => {
    // The preview keeps React events to itself, so taps on highlights are read from the table directly.
    const open = (event: MouseEvent) => openSelectionToolbar(event as unknown as ReactMouseEvent<HTMLElement>);
    surface.addEventListener('click', open);
    return () => surface.removeEventListener('click', open);
  }, [openSelectionToolbar, surface]);
  useEffect(() => {
    dismissRef.current = () => {
      if (!toolbar.selectionToolbar) return false;
      toolbar.clearSelectionAndCloseToolbar();
      return true;
    };
    return () => { dismissRef.current = null; };
  });
  return toolbar;
}

function CompanionTablePreviewSelectionLayer(preview: MarkdownTableSelectionLayerProps) {
  const article = useContext(PreviewArticleContext)!;
  const toolbar = usePreviewToolbar(article, preview);
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const { onOpenExistingHighlight } = article.articleProps;
  const articleProps = onOpenExistingHighlight ? { ...article.articleProps, onOpenExistingHighlight: (nodeId: string) => {
    preview.onClosePreview();
    onOpenExistingHighlight(nodeId);
  } } : article.articleProps;
  return <div ref={setLayer}>
    <HighlightRangeHandleContainerContext.Provider value={layer}>
      <CompanionArticleSelectionLayer articleProps={articleProps} toolbar={toolbar} pending={article.pending} surface={preview.scrollSurface} />
    </HighlightRangeHandleContainerContext.Provider>
  </div>;
}

/** Gives the article's table preview the same selection toolbar and range handles as the article text. */
export function CompanionTablePreviewSelectionHost({ articleProps, children, editing, pending }: {
  articleProps: ImmersiveReadableArticleProps;
  children: ReactNode;
  editing: boolean;
  pending: ReturnType<typeof useCompanionPendingReadableArticle>;
}) {
  const appearance = useCompanionToolbarAppearance();
  const nodeId = articleProps.readableArticle.nodeId;
  const canCreateAnnotation = appearance.selectionToolbarEnabled && Boolean(articleProps.onCreateSelectionAnnotation) &&
    (articleProps.annotationDraft === true || canCreateSelectionAnnotation(articleProps.snapshot?.nodesById[nodeId])) && !editing;
  const host = useMemo(() => canCreateAnnotation ? { Layer: CompanionTablePreviewSelectionLayer, nodeId } : null,
    [canCreateAnnotation, nodeId]);
  return <PreviewArticleContext.Provider value={{ articleProps, canCreateAnnotation, pending }}>
    <MarkdownTableSelectionLayerContext.Provider value={host}>{children}</MarkdownTableSelectionLayerContext.Provider>
  </PreviewArticleContext.Provider>;
}
