import type { EditorAdapter } from '../../features/editor/adapters/EditorAdapter';
import { getActiveFeedReaderAdapter, isLibraryCovered } from '../components/feed/feedViewStore';
import { isPdfSurfaceActive, requestActivePdfEdge } from '../components/pdfSurfaceRegistration';

function getScrollableMetrics(adapter: EditorAdapter | null) {
  if (!adapter) return null;
  const metrics = adapter.getScrollMetrics();
  return metrics.clientHeight > 0 && metrics.scrollHeight > metrics.clientHeight ? metrics : null;
}

function resolveVisibleScrollEditor(editorRef: { current: EditorAdapter | null }) {
  return isLibraryCovered() ? getActiveFeedReaderAdapter() : editorRef.current;
}

function isPdfInView() {
  return !isLibraryCovered() && isPdfSurfaceActive();
}

export function canScrollCurrentDocument(adapter: EditorAdapter | null) {
  return isPdfInView() || Boolean(getScrollableMetrics(adapter));
}

export function createPaletteDocumentScrollActions(editorRef: { current: EditorAdapter | null }) {
  return {
    scrollDocumentBottom: () => {
      if (isPdfInView()) return requestActivePdfEdge('end');
      const editor = resolveVisibleScrollEditor(editorRef);
      const metrics = getScrollableMetrics(editor);
      if (!metrics || !editor) return false;
      editor.setScrollTop(metrics.scrollHeight - metrics.clientHeight);
      return true;
    },
    scrollDocumentTop: () => {
      if (isPdfInView()) return requestActivePdfEdge('start');
      const editor = resolveVisibleScrollEditor(editorRef);
      if (!getScrollableMetrics(editor) || !editor) return false;
      editor.setScrollTop(0);
      return true;
    }
  };
}
