import { useCallback, useContext, useEffect, useRef, useState, type RefObject } from 'react';

import type { EditorSelection, EditorTextAnchorDecoration } from '../adapters/EditorAdapter';
import { createRenderedTablePreviewAdapter } from '../adapters/renderedTablePreviewAdapter';
import type { MarkdownTablePlan } from '../model/markdownTablePlans';
import { isMarkdownTableInContent } from '../model/markdownTablePreviewHighlight';

import { MarkdownTableSelectionLayerContext, type MarkdownTableSelectionLayerHost } from './markdownTableSelectionLayer';
import type { MarkdownTablePreviewSource } from './useMarkdownTablePreviewHighlight';

type RangePreview = { nodeId: string; range: EditorSelection };

function useRangePreview(table: MarkdownTablePlan | undefined) {
  const [preview, setPreview] = useState<RangePreview | null>(null);
  useEffect(() => setPreview(null), [table]);
  const set = useCallback((nodeId: string, range: EditorSelection | null) => {
    setPreview((current) => range ? { nodeId, range } : current?.nodeId === nodeId ? null : current);
  }, []);
  const apply = (decorations: readonly EditorTextAnchorDecoration[]) => preview
    ? decorations.map((entry) => entry.nodeId === preview.nodeId ? { ...entry, ...preview.range } : entry)
    : decorations;
  return { apply, set };
}

export function useMarkdownTablePreviewSelection(table: MarkdownTablePlan | undefined, source: MarkdownTablePreviewSource) {
  const surrounding = useContext(MarkdownTableSelectionLayerContext);
  const host = table && surrounding && surrounding.nodeId === source.nodeId &&
    isMarkdownTableInContent(table, source.content) ? surrounding : null;
  const dismissRef = useRef<(() => boolean) | null>(null);
  const rangePreview = useRangePreview(table);
  const content = useRef(source.content);
  content.current = source.content;
  return { content, decorate: rangePreview.apply, dismissRef, host, previewRange: rangePreview.set };
}

export function MarkdownTablePreviewSelectionLayer({ host, onClosePreview, root, selection }: {
  host: MarkdownTableSelectionLayerHost;
  onClosePreview: () => void;
  root: RefObject<HTMLDivElement | null>;
  selection: ReturnType<typeof useMarkdownTablePreviewSelection>;
}) {
  const [target, setTarget] = useState<{ adapter: ReturnType<typeof createRenderedTablePreviewAdapter>['adapter'];
    scrollSurface: HTMLElement; surface: HTMLElement } | null>(null);
  const { content, previewRange } = selection;
  useEffect(() => {
    const surface = root.current;
    const scrollSurface = surface?.closest<HTMLElement>('[data-markdown-table-zoom-viewport]');
    if (!surface || !scrollSurface) return;
    const created = createRenderedTablePreviewAdapter({
      getContent: () => content.current, previewHighlightRange: previewRange, root: surface, viewport: scrollSurface
    });
    setTarget({ adapter: created.adapter, scrollSurface, surface });
    return () => {
      setTarget(null);
      created.destroy();
    };
  }, [content, previewRange, root]);
  return target ? <host.Layer {...target} dismissRef={selection.dismissRef} onClosePreview={onClosePreview} /> : null;
}
