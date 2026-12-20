import { isolateHistory } from '@codemirror/commands';
import { EditorSelection, EditorState, StateField, Transaction, type ChangeSpec, type TransactionSpec } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView } from '@codemirror/view';

import { getFormulaClozeEditorPresentation } from '../../formula-cloze/model/formulaClozePresentation';
import { getImageClozeEditorPresentation } from '../../image-cloze/model/imageClozePresentation';
import { findRepeatedVisualRange, type RepeatedVisualRange } from '../../image-cloze/model/inPlaceClozeReveal';

import { whenCompositionSettles } from './compositionSettled';
import { activeNodeIdFacet, imageClozePresentationVersionFacet, resolveEditorDisplayMode } from './liveMarkdownState';

function readRange(state: EditorState): RepeatedVisualRange | null {
  const nodeId = state.facet(activeNodeIdFacet);
  if (!nodeId || resolveEditorDisplayMode(state) === 'source') return null;
  const imageKeys = getImageClozeEditorPresentation(nodeId)?.repeatedImageKeys;
  const formulas = getFormulaClozeEditorPresentation(nodeId);
  const formula = formulas?.omitsRepeatedFormula ? formulas.regions[0] : undefined;
  return imageKeys?.length || formula ? findRepeatedVisualRange(state.doc.toString(), { formula, imageKeys }) : null;
}

function changesInside(transaction: Transaction, range: RepeatedVisualRange) {
  let inside = false;
  transaction.changes.iterChangedRanges((from, to) => { inside ||= from < range.to && to > range.from; });
  return inside;
}

/** Text typed around the visual moves it; parsing again mid-word could lose a formula whose closing line is being typed on. */
function moveRange(range: RepeatedVisualRange, transaction: Transaction): RepeatedVisualRange {
  const from = transaction.changes.mapPos(range.from, 1);
  let to = transaction.changes.mapPos(range.to, -1);
  let { missingBreaks } = range;
  while (missingBreaks > 0 && transaction.state.doc.sliceString(to, to + 1) === '\n') {
    to += 1;
    missingBreaks -= 1;
  }
  return { ...range, from, to, missingBreaks };
}

const repeatedVisualField = StateField.define<RepeatedVisualRange | null>({
  create: readRange,
  update(range, transaction) {
    const { startState, state } = transaction;
    if (startState.facet(activeNodeIdFacet) !== state.facet(activeNodeIdFacet) ||
      startState.facet(imageClozePresentationVersionFacet) !== state.facet(imageClozePresentationVersionFacet) ||
      resolveEditorDisplayMode(startState) !== resolveEditorDisplayMode(state)) return readRange(state);
    if (!transaction.docChanged) return range;
    return range && !changesInside(transaction, range) ? moveRange(range, transaction) : readRange(state);
  },
  provide: field => [
    EditorView.decorations.from(field, coverRange),
    EditorView.atomicRanges.of(view => coverRange(view.state.field(field)))
  ]
});

function coverRange(range: RepeatedVisualRange | null): DecorationSet {
  return range ? Decoration.set(Decoration.replace({}).range(range.from, range.to)) : Decoration.none;
}

export function haveRepeatedClozeVisualChanged(before: EditorState, after: EditorState) {
  return before.field(repeatedVisualField, false) !== after.field(repeatedVisualField, false);
}

/** Text from an input method follows the covered visual directly until it is final. */
export function followsRepeatedClozeVisual(state: EditorState, position: number) {
  return state.field(repeatedVisualField, false)?.to === position;
}

/** Drops the line styles and widgets of the covered visual, which would otherwise shape the text that follows it. */
export function omitRepeatedClozeVisual(state: EditorState, decorations: DecorationSet) {
  const range = state.field(repeatedVisualField, false);
  if (!range) return decorations;
  return decorations.update({
    filter: (from, to) => from < range.from || from >= range.to || to > range.to || (from === to && !range.ownLine)
  });
}

function keepVisual(transaction: Transaction, range: RepeatedVisualRange): Transaction | TransactionSpec | readonly TransactionSpec[] {
  const changes: ChangeSpec[] = [];
  const composing = transaction.isUserEvent('input.type.compose');
  const breaks = (text: string) => {
    if (!text || composing) return text;
    let missing = range.missingBreaks;
    for (const char of text) {
      if (char !== '\n' || missing === 0) break;
      missing -= 1;
    }
    return '\n'.repeat(missing) + text;
  };
  let adjusted = false;
  let edited = range.to;
  let insertedTo = 0;
  transaction.changes.iterChanges((from, to, _fromB, toB, inserted) => {
    const text = inserted.toString();
    const touches = from < range.to && to > range.from || from === range.to || (range.ownLine && from === range.from && to === from);
    if (!touches) {
      changes.push({ from, to, insert: text });
      return;
    }
    const insert = breaks(text);
    adjusted ||= from < range.to || insert !== text;
    edited = Math.max(to, range.to);
    insertedTo = toB;
    if (from < range.from) changes.push({ from, to: range.from });
    if (insert || edited > range.to) changes.push({ from: range.to, to: edited, insert });
  });
  if (!adjusted) return transaction;
  if (changes.length === 0) return [];
  const next = transaction.startState.changes(changes);
  const shift = next.mapPos(edited, 1) - insertedTo;
  const place = (position: number) => Math.min(next.newLength, Math.max(0, position + shift));
  const { main } = transaction.newSelection;
  const isolation = transaction.annotation(isolateHistory);
  const userEvent = transaction.annotation(Transaction.userEvent);
  return {
    ...(isolation ? { annotations: isolateHistory.of(isolation) } : {}),
    ...(userEvent ? { userEvent } : {}),
    changes: next,
    effects: transaction.effects,
    scrollIntoView: transaction.scrollIntoView,
    selection: { anchor: place(main.anchor), head: place(main.head) }
  };
}

/** The caret never rests before a covered visual on its own lines: both sides look the same, and text belongs after it. */
function settleSelection(selection: EditorSelection, range: RepeatedVisualRange, previousHead: number) {
  if (!range.ownLine) return null;
  const settle = (position: number) => position < range.from || position >= range.to ? position
    : previousHead === range.to && range.from > 0 ? range.from - 1 : range.to;
  const ranges = selection.ranges.map(({ anchor, head }) => EditorSelection.range(settle(anchor), settle(head)));
  return ranges.every((value, index) => value.eq(selection.ranges[index]!)) ? null : EditorSelection.create(ranges, selection.mainIndex);
}

const keepVisualFilter = EditorState.transactionFilter.of(transaction => {
  const range = transaction.startState.field(repeatedVisualField, false);
  if (!range) return transaction;
  if (transaction.docChanged) {
    return transaction.isUserEvent('input') || transaction.isUserEvent('delete') || transaction.isUserEvent('move')
      ? keepVisual(transaction, range) : transaction;
  }
  const settled = transaction.selection && settleSelection(transaction.selection, range, transaction.startState.selection.main.head);
  return settled ? [transaction, { selection: settled, sequential: true }] : transaction;
});

function lacksBreaks(state: EditorState) {
  const range = state.field(repeatedVisualField, false);
  return range && range.missingBreaks > 0 && range.to < state.doc.length ? range : null;
}

/** Separates input method text from the covered visual; as part of the same typing, it is undone together with it. */
const separateComposedText = whenCompositionSettles(
  update => update.transactions.some(transaction => transaction.isUserEvent('input.type.compose')) && lacksBreaks(update.state) !== null,
  view => {
    const range = lacksBreaks(view.state);
    if (!range) return;
    const changes = view.state.changes({ from: range.to, insert: '\n'.repeat(range.missingBreaks) });
    view.dispatch({ changes, selection: view.state.selection.map(changes, 1), userEvent: 'input.type.compose' });
  }
);

const settleOnFocus = EditorView.updateListener.of(update => {
  const range = update.state.field(repeatedVisualField, false);
  if (!range || !update.focusChanged || !update.view.hasFocus) return;
  const selection = settleSelection(update.state.selection, range, -1);
  if (selection) update.view.dispatch({ selection });
});

/** Leaves out an answer's copy of the image or formula its question already shows, while the saved answer keeps it. */
export const repeatedClozeVisualExtension = [repeatedVisualField, keepVisualFilter, separateComposedText, settleOnFocus];
