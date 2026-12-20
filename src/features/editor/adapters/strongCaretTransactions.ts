import { isolateHistory } from '@codemirror/commands';
import { EditorState, Transaction, type ChangeSpec, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { repairStrongChange, type StrongChange } from '../model/strongChangeRepair';

import { strongSpansAt } from './strongCaretSpans';

const STRUCTURAL_INPUT_EVENTS = ['input.format', 'input.list', 'input.complete'];

function settleCaret(transaction: Transaction): Transaction | readonly TransactionSpec[] {
  const selection = transaction.selection;
  if (!selection || selection.ranges.length !== 1 || !selection.main.empty || transaction.startState.readOnly) return transaction;
  const { head } = selection.main;
  const clicked = transaction.isUserEvent('select.pointer');
  for (const span of strongSpansAt(transaction.startState, head)) {
    // Clicks settle outside the bold text; nothing ever rests between the two characters of a marker.
    const atStart = clicked ? head === span.contentFrom : span.from < head && head < span.contentFrom;
    const atEnd = clicked ? head === span.contentTo : span.contentTo < head && head < span.to;
    if (atStart || atEnd) return [transaction, { selection: { anchor: atStart ? span.from : span.to }, sequential: true }];
  }
  return transaction;
}

function readChanges(transaction: Transaction) {
  const { main } = transaction.startState.selection;
  const others: StrongChange[] = [];
  let edited: StrongChange | null = null;
  transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const change = { from, insert: inserted.toString(), to };
    if (!edited && from <= main.to && to >= main.from) edited = change;
    else others.push(change);
  });
  return { edited: edited as StrongChange | null, others };
}

function keepMarkersPaired(transaction: Transaction): Transaction | TransactionSpec {
  const { startState } = transaction;
  const userEdit = transaction.isUserEvent('input') || transaction.isUserEvent('delete');
  if (!userEdit || STRUCTURAL_INPUT_EVENTS.some((event) => transaction.isUserEvent(event))) return transaction;
  if (startState.selection.ranges.length !== 1) return transaction;
  const { edited, others } = readChanges(transaction);
  if (!edited) return transaction;
  const repaired = repairStrongChange({
    change: edited,
    endSpans: strongSpansAt(startState, edited.to),
    slice: (from, to) => startState.sliceDoc(from, to),
    startSpans: strongSpansAt(startState, edited.from),
    typed: transaction.isUserEvent('input.type')
  });
  if (!repaired) return transaction;
  const shift = others.reduce((total, change) =>
    change.to <= repaired.from ? total + change.insert.length - (change.to - change.from) : total, 0);
  const changes: ChangeSpec[] = [...others, { from: repaired.from, insert: repaired.insert, to: repaired.to }];
  const userEvent = transaction.annotation(Transaction.userEvent);
  const isolation = transaction.annotation(isolateHistory);
  return {
    ...(isolation ? { annotations: isolateHistory.of(isolation) } : {}),
    changes,
    effects: transaction.effects,
    scrollIntoView: transaction.scrollIntoView,
    selection: { anchor: repaired.from + shift + repaired.caret },
    ...(userEvent ? { userEvent } : {})
  };
}

export const strongCaretTransactionFilter = EditorState.transactionFilter.of((transaction) =>
  transaction.docChanged ? keepMarkersPaired(transaction) : settleCaret(transaction));

/** Both sides of a hidden marker share one DOM position, so typed text follows the caret side instead. */
export const strongCaretInputHandler = EditorView.inputHandler.of((view, from, to, text) => {
  const { main, ranges } = view.state.selection;
  if (view.composing || from !== to || !main.empty || ranges.length !== 1 || from === main.head) return false;
  const lower = Math.min(from, main.head);
  const upper = Math.max(from, main.head);
  const acrossMarker = strongSpansAt(view.state, main.head).some((span) =>
    (span.from === lower && span.contentFrom === upper) || (span.contentTo === lower && span.to === upper));
  if (!acrossMarker) return false;
  view.dispatch({
    changes: { from: main.head, insert: text },
    scrollIntoView: true,
    selection: { anchor: main.head + text.length },
    userEvent: 'input.type'
  });
  return true;
});
