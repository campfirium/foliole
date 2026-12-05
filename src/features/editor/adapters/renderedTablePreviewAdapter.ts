import type { EditorAdapter, EditorSelection } from './EditorAdapter';
import {
  canSelectSourceRange,
  paintRenderedTableReadingSelection,
  resolveRenderedTableCaretRect,
  resolveRenderedTablePositionAtPoint
} from './liveMarkdownTableGeometry';
import { resolveRenderedTableSelection } from './liveMarkdownTableSelection';

interface RenderedTablePreviewAdapterArgs {
  getContent: () => string;
  previewHighlightRange: (nodeId: string, range: EditorSelection | null) => void;
  root: HTMLElement;
  viewport: HTMLElement;
}

// A handle for a character scrolled out of the table viewport would float over the surrounding chrome.
function isInside(rect: DOMRect, bounds: DOMRect) {
  return rect.bottom > bounds.top && rect.top < bounds.bottom && rect.left >= bounds.left - 1 && rect.left <= bounds.right + 1;
}

/** The selection part of an editor, backed by a table rendered outside CodeMirror. */
export function createRenderedTablePreviewAdapter({ getContent, previewHighlightRange, root, viewport }: RenderedTablePreviewAdapterArgs) {
  let reading: EditorSelection | null = null;
  const layoutListeners = new Set<() => void>();
  // Zooming rewrites a style and a color change rebuilds the table; neither raises a scroll event.
  const observer = new MutationObserver(() => {
    if (reading) paintRenderedTableReadingSelection(root, reading);
    layoutListeners.forEach((listener) => listener());
  });
  observer.observe(viewport, { attributeFilter: ['style'], attributes: true, childList: true, subtree: true });

  const adapter: Partial<EditorAdapter> = {
    canSelectSourceRange: (range) => canSelectSourceRange(root, range),
    getContent,
    getDocumentPositionAtClientPoint: (x, y) => resolveRenderedTablePositionAtPoint(root, x, y),
    getPositionClientRect: (position) => {
      const rect = resolveRenderedTableCaretRect(root, position);
      return rect && isInside(rect, viewport.getBoundingClientRect()) ? rect : null;
    },
    getRenderedTableSelection: () => resolveRenderedTableSelection(root),
    getSelection: () => ({ from: 0, to: 0 }),
    getSelectionRanges: () => [],
    onScroll: (listener) => {
      const notify = () => listener({ userInitiated: true });
      layoutListeners.add(notify);
      return () => { layoutListeners.delete(notify); };
    },
    setHighlightRangePreview: previewHighlightRange,
    setReadingSelection: (range) => {
      if (!range && !reading) return;
      reading = range;
      paintRenderedTableReadingSelection(root, range);
    },
    setSelection: () => {}
  };

  return {
    adapter: adapter as EditorAdapter,
    destroy() {
      observer.disconnect();
      layoutListeners.clear();
      if (reading) paintRenderedTableReadingSelection(root, null);
      reading = null;
    }
  };
}
