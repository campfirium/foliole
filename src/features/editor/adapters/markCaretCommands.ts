import { EditorSelection, Prec } from '@codemirror/state';
import { Direction, keymap, type Command, type EditorView } from '@codemirror/view';

import { isHiddenBetween, type HiddenMarkerRun } from '../model/inlineMarkSpans';

import { hiddenMarkerRunsAt, isComposingMarkedText } from './markCaretSpans';

function editableCaret(view: EditorView) {
  const { readOnly, selection } = view.state;
  if (isComposingMarkedText(view) || readOnly || selection.ranges.length !== 1 || !selection.main.empty) return null;
  return selection.main.head;
}

/** Moves the caret across hidden markers, then lets the regular command run. */
function hopBefore(step: (run: HiddenMarkerRun, position: number) => number | null): Command {
  return (view) => {
    const start = editableCaret(view);
    if (start === null) return false;
    const runs = hiddenMarkerRunsAt(view.state, start);
    let position = start;
    for (let next: number | null = start; next !== null;) {
      position = next;
      next = runs.map((run) => step(run, position)).find((target) => target !== null) ?? null;
    }
    if (position !== start) view.dispatch({ selection: { anchor: position } });
    return false;
  };
}

const hopBackward = hopBefore(({ from, to }, position) => from < position && position <= to ? from : null);
const hopForward = hopBefore(({ from, to }, position) => from <= position && position < to ? to : null);
const hopOutside = hopBefore(({ closing, from, to }, position) => {
  if (closing) return from <= position && position < to ? to : null;
  return from < position && position <= to ? from : null;
});

/** Extending a selection never spends a key press on an invisible marker. */
function extendPastMarker(towardsRight: boolean): Command {
  return (view) => {
    const { main, ranges } = view.state.selection;
    if (ranges.length !== 1) return false;
    const forward = towardsRight === (view.textDirectionAt(main.head) === Direction.LTR);
    const runs = hiddenMarkerRunsAt(view.state, main.head);
    let { head } = view.moveByChar(EditorSelection.cursor(main.head), forward);
    if (!isHiddenBetween(runs, Math.min(main.head, head), Math.max(main.head, head))) return false;
    for (let previous = main.head; previous !== head && isHiddenBetween(runs, Math.min(main.head, head), Math.max(main.head, head));) {
      previous = head;
      ({ head } = view.moveByChar(EditorSelection.cursor(head), forward));
    }
    view.dispatch({ scrollIntoView: true, selection: { anchor: main.anchor, head }, userEvent: 'select' });
    return true;
  };
}

export const markCaretKeymap = Prec.highest(keymap.of([
  ...['Backspace', 'Shift-Backspace', 'Alt-Backspace', 'Mod-Backspace'].map((key) => ({ key, run: hopBackward })),
  ...['Delete', 'Alt-Delete', 'Mod-Delete'].map((key) => ({ key, run: hopForward })),
  { mac: 'Ctrl-h', run: hopBackward },
  { mac: 'Ctrl-d', run: hopForward },
  { key: 'Enter', run: hopOutside },
  { key: 'Shift-Enter', run: hopOutside },
  { key: 'Shift-ArrowLeft', run: extendPastMarker(false) },
  { key: 'Shift-ArrowRight', run: extendPastMarker(true) }
]));
