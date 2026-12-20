import { deleteCharBackward } from '@codemirror/commands';
import { Prec, type Range } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, keymap } from '@codemirror/view';

import { getEditorDisplayMode, type EditorDisplayMode } from '../model/editorDisplayMode';
import { collectHiddenMarkerRuns, collectInlineMarkSpans, HIDDEN_MARKERS } from '../model/inlineMarkSpans';
import { collectMarkdownMathRangesFromTree } from '../model/markdownMathRanges';

import type { PreviewMarkdownParse } from './liveMarkdownDecorations';
import type { EditedMathRange } from './liveMarkdownMathEditState';
import { isMarkCaretSupported } from './markCaretSpans';

function isHiddenMarker(source: string, from: number, to: number, decoration: Decoration) {
  return to - from <= 2 && decoration.spec.class === undefined && decoration.spec.widget === undefined &&
    HIDDEN_MARKERS.includes(source.slice(from, to));
}

/** Touching markers form one range, so an arrow key crosses them in one step. */
function collectLineMarkerRanges(source: string, position: number) {
  const lineFrom = source.lastIndexOf('\n', position - 1) + 1;
  const lineEnd = source.indexOf('\n', position);
  const lineTo = lineEnd < 0 ? source.length : lineEnd;
  const runs = collectHiddenMarkerRuns(collectInlineMarkSpans(source.slice(lineFrom, lineTo), lineFrom));
  return { lineTo, ranges: runs.map((run) => Decoration.mark({}).range(run.from, run.to)) };
}

export function buildPreviewAtomicRangeSet(
  parsed: PreviewMarkdownParse,
  editedMathRange: EditedMathRange | null,
  decorations: DecorationSet,
  displayMode: EditorDisplayMode = getEditorDisplayMode()
): DecorationSet {
  const ranges: Range<Decoration>[] = [];
  if (displayMode === 'source') return Decoration.none;
  const { markdownTree, source } = parsed;
  const markCaretSupported = isMarkCaretSupported();
  let collectedTo = -1;
  decorations.between(0, source.length, (from, to, decoration) => {
    const atomicPrefix = decoration.spec.atomicListPrefix === true && !source.slice(from, to).includes('\n');
    if (atomicPrefix) ranges.push(decoration.range(from, to));
    else if (markCaretSupported && from > collectedTo && isHiddenMarker(source, from, to, decoration)) {
      const line = collectLineMarkerRanges(source, from);
      ranges.push(...line.ranges);
      collectedTo = line.lineTo;
    }
  });
  const mathRanges = collectMarkdownMathRangesFromTree(markdownTree, source);
  for (const mathRange of mathRanges) {
    if (editedMathRange?.from === mathRange.from && editedMathRange.to === mathRange.to) continue;
    ranges.push(Decoration.mark({}).range(mathRange.from, mathRange.to));
  }
  return Decoration.set(ranges, true);
}

function deleteBackwardAcrossListPrefix(view: EditorView) {
  if (view.composing || view.state.readOnly) return false;
  const atomicRanges = view.state.facet(EditorView.atomicRanges).map((provide) => provide(view));
  const afterPrefix = view.state.selection.ranges.some(({ empty, head }) =>
    empty && atomicRanges.some((ranges) => {
      let found = false;
      ranges.between(head, head, (_from, to, decoration) => {
        if (to === head && decoration instanceof Decoration && decoration.spec.atomicListPrefix === true) {
          found = true;
        }
      });
      return found;
    })
  );
  return afterPrefix && deleteCharBackward(view);
}

export const renderedListPrefixKeymap = Prec.highest(keymap.of([
  { key: 'Backspace', run: deleteBackwardAcrossListPrefix }
]));
