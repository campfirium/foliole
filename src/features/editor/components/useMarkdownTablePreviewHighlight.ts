import { useContext, useEffect, useRef, useState, type MouseEvent } from 'react';

import type { EditorTextAnchorDecoration } from '../adapters/EditorAdapter';
import { MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE, resolveRenderedTableSelection } from '../adapters/liveMarkdownTableSelection';
import type { MarkdownTablePlan } from '../model/markdownTablePlans';
import {
  findRemovableHighlight,
  isMarkdownTableInContent,
  resolveSelectionHighlightAction,
  type MarkdownTablePreviewHighlightAction
} from '../model/markdownTablePreviewHighlight';

import { MarkdownTableHighlightHostContext } from './markdownTableHighlightHost';

export interface MarkdownTablePreviewSource {
  content: string;
  decorations: readonly EditorTextAnchorDecoration[] | undefined;
  nodeId: string | null | undefined;
}

export function useMarkdownTablePreviewHighlight(table: MarkdownTablePlan | undefined, source: MarkdownTablePreviewSource) {
  const surrounding = useContext(MarkdownTableHighlightHostContext);
  const mapped = Boolean(table && isMarkdownTableInContent(table, source.content));
  const decorations = (mapped ? source.decorations : undefined) ?? table?.anchorDecorations ?? [];
  const host = mapped && surrounding && surrounding.nodeId === source.nodeId ? surrounding : null;
  const root = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<MarkdownTablePreviewHighlightAction | null>(null);
  const [tapped, setTapped] = useState<MarkdownTablePreviewHighlightAction | null>(null);
  const [failed, setFailed] = useState<MarkdownTablePreviewHighlightAction['kind'] | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef({ content: source.content, decorations });
  latest.current = { content: source.content, decorations };

  useEffect(() => {
    setSelected(null);
    setTapped(null);
    setFailed(null);
    const read = () => {
      const range = root.current ? resolveRenderedTableSelection(root.current) : null;
      const action = range && range !== 'unmappable'
        ? resolveSelectionHighlightAction(latest.current.decorations, latest.current.content, range) : null;
      setSelected(action);
      // A selection that gets no action must not leave an earlier tap's button standing in for it.
      if (range) setTapped(null);
    };
    document.addEventListener('selectionchange', read);
    return () => document.removeEventListener('selectionchange', read);
  }, [table]);

  const onTableClick = (event: MouseEvent) => {
    if (window.getSelection()?.isCollapsed === false) return;
    const piece = event.target instanceof Element ? event.target.closest(`[${MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE}]`) : null;
    const from = Number(piece?.getAttribute(MARKDOWN_TABLE_SOURCE_FROM_ATTRIBUTE));
    const nodeId = piece ? findRemovableHighlight(decorations, from, from + (piece.textContent?.length ?? 0)) : null;
    setTapped(nodeId ? { kind: 'remove', nodeId } : null);
    setFailed(null);
  };

  const action = host ? selected ?? tapped : null;
  const run = async () => {
    if (!host || !action || busy) return;
    setBusy(true);
    setFailed(null);
    const saved = await (action.kind === 'create'
      ? host.createHighlight(action, source.content) : host.removeHighlight(action.nodeId)).catch(() => false);
    setBusy(false);
    if (!saved) return setFailed(action.kind);
    window.getSelection()?.removeAllRanges();
    setSelected(null);
    setTapped(null);
  };

  return { action, busy, decorations, failed: host ? failed : null, onTableClick, root, run };
}
