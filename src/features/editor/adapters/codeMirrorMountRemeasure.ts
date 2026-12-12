import type { EditorView } from '@codemirror/view';

import { notifyEditorBlockResized } from './codeMirrorReadingAnchor';

type MeasuredViewState = { mustMeasureContent: boolean | 'refresh' };

function viewStateOf(view: EditorView) {
  return (view as unknown as { viewState?: MeasuredViewState }).viewState;
}

/** Whether this CodeMirror build still exposes the flag the mount remeasure relies on. */
export function canForceCodeMirrorContentMeasure(view: EditorView) {
  const viewState = viewStateOf(view);
  return Boolean(viewState && 'mustMeasureContent' in viewState);
}

/**
 * A new editor's first measurements run in CodeMirror's "refresh" mode, which replaces the measured
 * height of fully collapsed lines (hidden frontmatter, a hidden title) with an estimated line height.
 * Nothing measures again while the content element keeps its min-height, so clicks over the body map
 * into the hidden lines until the first redraw. One plain measurement right after each refresh
 * (the mount one and the one after web fonts load) restores the real heights.
 */
export function remeasureCodeMirrorAfterMountRefresh(view: EditorView) {
  if (!canForceCodeMirrorContentMeasure(view)) return;
  const request = {
    read: () => null,
    write: () => {
      const viewState = viewStateOf(view);
      if (!viewState || view.dom.isConnected === false) return;
      if (!viewState.mustMeasureContent) viewState.mustMeasureContent = true;
      // A pending request makes CodeMirror run its measure loop once more, now as a plain measurement.
      view.requestMeasure({ read: () => null });
    }
  };
  view.requestMeasure(request);
  void document.fonts?.ready.then(() => {
    if (!view.dom.isConnected) return;
    view.requestMeasure(request);
    notifyEditorBlockResized(view.dom);
  });
}
