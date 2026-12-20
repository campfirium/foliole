import { isolateHistory } from '@codemirror/commands';
import { EditorState, Transaction, type ChangeSpec, type TransactionSpec } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

import { repairInlineMarkChange, type MarkChange } from '../model/inlineMarkChangeRepair';
import { isHiddenBetween } from '../model/inlineMarkSpans';

import { continuePendingMark, setPendingMarkEnd } from './markCaretPending';
import { hiddenMarkerRunsAt, inlineMarkSpansAt } from './markCaretSpans';

const STRUCTURAL_INPUT_EVENTS = ['input.format', 'input.list', 'input.complete'];

function settleCaret(transaction: Transaction): Transaction | readonly TransactionSpec[] {
  const selection = transaction.selection;
  if (!selection || selection.ranges.length !== 1 || !selection.main.empty || transaction.startState.readOnly) return transaction;
  const { head } = selection.main;
  const clicked = transaction.isUserEvent('select.pointer');
  const previous = transaction.startState.selection.main.head;
  for (const run of hiddenMarkerRunsAt(transaction.startState, head)) {
    if (head < run.from || head > run.to) continue;
    // Clicks settle outside the styled text; nothing ever rests between the two characters of a marker.
    const insideMarker = run.spans.some((span) =>
      (span.from < head && head < span.contentFrom) || (span.contentTo < head && head < span.to));
    const outside = run.closing ? run.to : run.from;
    // A keyboard that moves the caret by single characters crosses the whole edge instead of sticking to it.
    const crossed = previous === run.from ? run.to : previous === run.to ? run.from : outside;
    const target = clicked ? outside : crossed;
    if (head !== target && (clicked || insideMarker)) return [transaction, { selection: { anchor: target }, sequential: true }];
  }
  return transaction;
}

function readChanges(transaction: Transaction) {
  const { main } = transaction.startState.selection;
  const others: MarkChange[] = [];
  let edited: MarkChange | null = null;
  transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const change = { from, insert: inserted.toString(), to };
    if (!edited && from <= main.to && to >= main.from) edited = change;
    else others.push(change);
  });
  return { edited: edited as MarkChange | null, others };
}

function readUserEvent(transaction: Transaction) {
  const userEvent = transaction.annotation(Transaction.userEvent);
  return userEvent ? { userEvent } : {};
}

function keepMarkersPaired(transaction: Transaction): Transaction | TransactionSpec {
  const { startState } = transaction;
  const userEdit = transaction.isUserEvent('input') || transaction.isUserEvent('delete');
  if (!userEdit || STRUCTURAL_INPUT_EVENTS.some((event) => transaction.isUserEvent(event))) return transaction;
  if (startState.selection.ranges.length !== 1) return transaction;
  const { edited, others } = readChanges(transaction);
  if (!edited) return transaction;
  const continued = others.length === 0 ? continuePendingMark(transaction, edited) : null;
  if (continued) return { ...continued, scrollIntoView: transaction.scrollIntoView, ...readUserEvent(transaction) };
  const repaired = repairInlineMarkChange({
    change: edited,
    endSpans: inlineMarkSpansAt(startState, edited.to),
    slice: (from, to) => startState.sliceDoc(from, to),
    startSpans: inlineMarkSpansAt(startState, edited.from),
    typed: transaction.isUserEvent('input.type')
  });
  if (!repaired) return transaction;
  const shift = others.reduce((total, change) =>
    change.to <= repaired.from ? total + change.insert.length - (change.to - change.from) : total, 0);
  const start = repaired.from + shift;
  const pendingEffects = repaired.pendingEnd ? [setPendingMarkEnd.of({
    at: start + repaired.caret,
    kinds: repaired.pendingEnd.kinds,
    markers: repaired.pendingEnd.markers,
    markersFrom: start + repaired.pendingEnd.offset,
    textFrom: start + repaired.caret
  })] : [];
  const changes: ChangeSpec[] = [...others, { from: repaired.from, insert: repaired.insert, to: repaired.to }];
  const isolation = transaction.annotation(isolateHistory);
  return {
    ...(isolation ? { annotations: isolateHistory.of(isolation) } : {}),
    changes,
    effects: [...transaction.effects, ...pendingEffects],
    scrollIntoView: transaction.scrollIntoView,
    selection: { anchor: start + repaired.caret },
    ...readUserEvent(transaction)
  };
}

export const markCaretTransactionFilter = EditorState.transactionFilter.of((transaction) =>
  transaction.docChanged ? keepMarkersPaired(transaction) : settleCaret(transaction));

/** Both sides of a hidden marker share one DOM position, so typed text follows the caret side instead. */
export const markCaretInputHandler = EditorView.inputHandler.of((view, from, to, text) => {
  const { main, ranges } = view.state.selection;
  if (view.composing || from !== to || !main.empty || ranges.length !== 1 || from === main.head) return false;
  const lower = Math.min(from, main.head);
  const upper = Math.max(from, main.head);
  if (!isHiddenBetween(hiddenMarkerRunsAt(view.state, main.head), lower, upper)) return false;
  view.dispatch({
    changes: { from: main.head, insert: text },
    scrollIntoView: true,
    selection: { anchor: main.head + text.length },
    userEvent: 'input.type'
  });
  return true;
});
