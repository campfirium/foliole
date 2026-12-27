import type { EditorView } from '@codemirror/view';

type MeasureTextSize = (this: object) => { charWidth: number; lineHeight: number; textHeight: number };

interface MeasuredDocView {
  measureTextSize?: MeasureTextSize;
  tile?: { dom?: HTMLElement };
}

function docViewOf(view: EditorView) {
  return (view as unknown as { docView?: MeasuredDocView }).docView;
}

/** Whether this CodeMirror build still measures its sample line the way the override relies on. */
export function canStabilizeCodeMirrorTextSize(view: EditorView) {
  const docView = docViewOf(view);
  return typeof docView?.measureTextSize === 'function' && Boolean(docView.tile?.dom);
}

/**
 * CodeMirror takes its standard line height from the first short plain line it has drawn, and forgets every
 * measured height when that value changes. Here a short paragraph carries paragraph spacing and a bare line does
 * not, so scrolling such a line in or out dropped the real heights of the whole document: the text jumped by
 * screens or stayed blank. Reporting no drawn lines makes CodeMirror measure its own sample line every time.
 */
export function stabilizeCodeMirrorTextSize(view: EditorView) {
  const docView = docViewOf(view);
  const measure = docView?.measureTextSize;
  if (!docView || !measure || !canStabilizeCodeMirrorTextSize(view)) return;
  docView.measureTextSize = () => measure.call({
    tile: { blockTiles: () => undefined, dom: docView.tile?.dom },
    view
  });
}
