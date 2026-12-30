import { ChangeSet, EditorSelection, EditorState, StateEffect, StateField, type Extension, type Range, type Transaction } from '@codemirror/state';
import { Decoration, EditorView } from '@codemirror/view';

import { STRUCTURE_EDIT_EVENT } from '../model/structureEditKeptText';

export interface EditorFocusedRange {
  from: number;
  to: number;
  /** Text was moved or rewritten around the range, so whoever set it has to look the place up again. */
  isStale: boolean;
}

export const setFocusedRangeEffect = StateEffect.define<{ from: number; to: number } | null>();

function isStepThroughHistory(transaction: Transaction) {
  return transaction.isUserEvent('undo') || transaction.isUserEvent('redo');
}

function reachesOutside(changes: ChangeSet, { from, to }: EditorFocusedRange) {
  let isOutside = false;
  changes.iterChangedRanges((fromA, toA) => { isOutside ||= fromA < from || toA > to; });
  return isOutside;
}

const focusedRangeField = StateField.define<EditorFocusedRange | null>({
  create: () => null,
  update(value, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setFocusedRangeEffect)) return effect.value && { ...effect.value, isStale: false };
    }
    if (!value || !transaction.docChanged) return value;
    return {
      from: transaction.changes.mapPos(value.from, -1),
      isStale: value.isStale || transaction.isUserEvent(STRUCTURE_EDIT_EVENT) ||
        (isStepThroughHistory(transaction) && reachesOutside(transaction.changes, value)),
      to: transaction.changes.mapPos(value.to, 1)
    };
  }
});

const hideOutside = EditorView.decorations.compute([focusedRangeField, 'doc'], state => {
  const range = state.field(focusedRangeField);
  if (!range) return Decoration.none;
  const hidden: Range<Decoration>[] = [];
  const before = range.from - 1;
  const after = state.doc.lineAt(range.to).to + 1;
  if (before > 0) hidden.push(Decoration.replace({ block: true }).range(0, before));
  if (after < state.doc.length) hidden.push(Decoration.replace({ block: true }).range(after, state.doc.length));
  return Decoration.set(hidden);
});

/** Typing next to the edge must not eat into text nobody can see. */
const guardOutside = EditorState.changeFilter.of(transaction => {
  const range = transaction.startState.field(focusedRangeField);
  const isTyped = ['input', 'delete', 'move'].some(event => transaction.isUserEvent(event));
  return range && isTyped ? [0, range.from, range.to, transaction.startState.doc.length] : true;
});

function clampSelection(selection: EditorSelection, { from, to }: Pick<EditorFocusedRange, 'from' | 'to'>) {
  const clamp = (position: number) => Math.max(from, Math.min(to, position));
  if (selection.ranges.every(range => range.from >= from && range.to <= to)) return null;
  return EditorSelection.create(selection.ranges.map(range => EditorSelection.range(clamp(range.anchor), clamp(range.head))), selection.mainIndex);
}

const keepCaretInside = EditorState.transactionFilter.of(transaction => {
  const range = transaction.startState.field(focusedRangeField);
  if (!range || !transaction.selection || transaction.docChanged || transaction.effects.some(effect => effect.is(setFocusedRangeEffect))) return transaction;
  const selection = clampSelection(transaction.selection, range);
  return selection ? [transaction, { selection }] : transaction;
});

export const focusedRangeExtension: Extension = [focusedRangeField, hideOutside, guardOutside, keepCaretInside];

export function getCodeMirrorFocusedRange(view: EditorView) {
  return view.state.field(focusedRangeField);
}

/** Shows one range alone; everything else is hidden and closed to typing until the range is cleared or the body is replaced. */
export function setCodeMirrorFocusedRange(view: EditorView, range: { from: number; to: number } | null) {
  if (!range && !getCodeMirrorFocusedRange(view)) return;
  const selection = range && clampSelection(view.state.selection, range);
  view.dispatch({ effects: setFocusedRangeEffect.of(range), ...(selection ? { selection } : {}) });
}
