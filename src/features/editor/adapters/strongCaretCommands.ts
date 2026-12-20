import { EditorSelection, Prec } from '@codemirror/state';
import { Direction, keymap, type Command, type EditorView } from '@codemirror/view';

import type { StrongSpan } from '../model/strongSpans';

import { strongSpansAt } from './strongCaretSpans';

function editableCaret(view: EditorView) {
  const { readOnly, selection } = view.state;
  if (view.composing || readOnly || selection.ranges.length !== 1 || !selection.main.empty) return null;
  return selection.main.head;
}

/** Moves the caret across a hidden marker, then lets the regular command run. */
function hopBefore(resolve: (spans: readonly StrongSpan[], position: number) => number): Command {
  return (view) => {
    const position = editableCaret(view);
    if (position === null) return false;
    const target = resolve(strongSpansAt(view.state, position), position);
    if (target !== position) view.dispatch({ selection: { anchor: target } });
    return false;
  };
}

const hopBackward = hopBefore((spans, position) => {
  const closed = spans.find((span) => span.to === position);
  if (closed) return closed.contentTo;
  return spans.find((span) => span.contentFrom === position)?.from ?? position;
});

const hopForward = hopBefore((spans, position) => {
  const opened = spans.find((span) => span.from === position);
  if (opened) return opened.contentFrom;
  return spans.find((span) => span.contentTo === position)?.to ?? position;
});

const hopOutside = hopBefore((spans, position) =>
  spans.find((span) => span.contentTo === position)?.to ??
  spans.find((span) => span.contentFrom === position)?.from ?? position);

function isHiddenMarker(view: EditorView, from: number, to: number) {
  return strongSpansAt(view.state, from).some((span) =>
    (span.from === from && span.contentFrom === to) || (span.contentTo === from && span.to === to));
}

/** Extending a selection never spends a key press on an invisible marker. */
function extendPastMarker(towardsRight: boolean): Command {
  return (view) => {
    const { main, ranges } = view.state.selection;
    if (ranges.length !== 1) return false;
    const forward = towardsRight === (view.textDirectionAt(main.head) === Direction.LTR);
    const crossed = view.moveByChar(EditorSelection.cursor(main.head), forward);
    if (!isHiddenMarker(view, Math.min(main.head, crossed.head), Math.max(main.head, crossed.head))) return false;
    const { head } = view.moveByChar(EditorSelection.cursor(crossed.head), forward);
    view.dispatch({ scrollIntoView: true, selection: { anchor: main.anchor, head }, userEvent: 'select' });
    return true;
  };
}

export const strongCaretKeymap = Prec.highest(keymap.of([
  ...['Backspace', 'Shift-Backspace', 'Alt-Backspace', 'Mod-Backspace'].map((key) => ({ key, run: hopBackward })),
  ...['Delete', 'Alt-Delete', 'Mod-Delete'].map((key) => ({ key, run: hopForward })),
  { mac: 'Ctrl-h', run: hopBackward },
  { mac: 'Ctrl-d', run: hopForward },
  { key: 'Enter', run: hopOutside },
  { key: 'Shift-Enter', run: hopOutside },
  { key: 'Shift-ArrowLeft', run: extendPastMarker(false) },
  { key: 'Shift-ArrowRight', run: extendPastMarker(true) }
]));
