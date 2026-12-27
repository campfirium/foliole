import type { Range } from '@codemirror/state';
import { Decoration, type DecorationSet, type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

const lineText = Decoration.mark({ class: 'cm-line-text' });

function markDrawnLines(view: EditorView): DecorationSet {
  const { from, to } = view.viewport;
  const ranges: Array<Range<Decoration>> = [];
  for (let line = view.state.doc.lineAt(from); ; line = view.state.doc.line(line.number + 1)) {
    if (line.length > 0) ranges.push(lineText.range(line.from, line.to));
    if (line.to >= to) return Decoration.set(ranges);
  }
}

/**
 * Wraps the text of every drawn line in a span, so no line counts as bare text.
 *
 * CodeMirror takes its standard line height from the first short line of bare text it has drawn, and forgets every
 * measured height when that value changes. Here a short paragraph carries paragraph spacing and a blank sample line
 * does not, so scrolling such a paragraph in or out dropped the real heights of the whole document: the text jumped
 * by screens or stayed blank. With no bare line to pick, CodeMirror always measures its own sample line.
 */
export const lineTextMarks = ViewPlugin.fromClass(class {
  decorations: DecorationSet;

  constructor(view: EditorView) {
    this.decorations = markDrawnLines(view);
  }

  update(update: ViewUpdate) {
    if (update.docChanged || update.viewportChanged) this.decorations = markDrawnLines(update.view);
  }
}, { decorations: (plugin) => plugin.decorations });
