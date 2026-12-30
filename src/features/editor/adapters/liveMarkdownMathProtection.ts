import { EditorState, type Transaction } from '@codemirror/state';

import { collectMarkdownMathRanges } from '../model/markdownMathRanges';
import { STRUCTURE_EDIT_EVENT } from '../model/structureEditKeptText';

import { getEditedMathRange, isEditedMathRange } from './liveMarkdownMathEditState';
import { followsRepeatedClozeVisual } from './liveMarkdownRepeatedClozeVisual';

function isCollapsedSelectionOutsideRange(transaction: Transaction, from: number, to: number) {
  return transaction.startState.selection.ranges.every((range) => {
    if (!range.empty) return false;
    return range.head <= from || range.head >= to;
  });
}

function deletesUneditedMathRangeFromOutside(transaction: Transaction, mathRanges: ReturnType<typeof collectMarkdownMathRanges>) {
  if (!transaction.docChanged) return false;

  const editedMathRange = getEditedMathRange(transaction.startState);
  let deletesMathRange = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    if (deletesMathRange || inserted.length > 0) return;
    for (const mathRange of mathRanges) {
      if (isEditedMathRange(editedMathRange, mathRange.from, mathRange.to)) continue;
      if (fromA <= mathRange.from && toA >= mathRange.to && isCollapsedSelectionOutsideRange(transaction, mathRange.from, mathRange.to)) {
        deletesMathRange = true;
        return;
      }
    }
  });

  return deletesMathRange;
}

function changesBlockMathClosingBoundaryFromOutside(transaction: Transaction, mathRanges: ReturnType<typeof collectMarkdownMathRanges>) {
  if (!transaction.docChanged) return false;

  const editedMathRange = getEditedMathRange(transaction.startState);
  let changesClosingBoundary = false;

  transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    if (changesClosingBoundary) return;
    for (const mathRange of mathRanges) {
      if (mathRange.display !== 'block' || isEditedMathRange(editedMathRange, mathRange.from, mathRange.to)) continue;
      if (!isCollapsedSelectionOutsideRange(transaction, mathRange.from, mathRange.to)) continue;
      if (fromA === mathRange.to && !followsRepeatedClozeVisual(transaction.startState, fromA) && (toA > fromA || !inserted.toString().startsWith('\n'))) {
        changesClosingBoundary = true;
        return;
      }
    }
  });

  return changesClosingBoundary;
}

function mayAffectProtectedMath(transaction: Transaction) {
  const doc = transaction.startState.doc;
  let candidate = false;
  transaction.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    if (candidate) return;
    // A whole formula includes an opening delimiter, content and a closing delimiter.
    if (!inserted.length && to - from >= 3) {
      const removed = doc.sliceString(from, to);
      candidate = removed.includes('$') || removed.includes('\\(') || removed.includes('\\[');
      if (candidate) return;
    }
    // Block ranges end at the end of a standalone closing line, including padding.
    if (from === to && inserted.sliceString(0, 1) === '\n') return;
    if (from < doc.length && !/[\r\n]/.test(doc.sliceString(from, from + 1))) return;
    const closing = doc.lineAt(from).text.trim();
    // Single-line display formulas (`$$x$$`, `\[x\]`) end their own line too.
    candidate = closing.endsWith('$$') || closing.endsWith('\\]');
  });
  return candidate;
}

export const protectCollapsedMathDeletion = EditorState.transactionFilter.of((transaction) => {
  if (!transaction.docChanged || transaction.isUserEvent(STRUCTURE_EDIT_EVENT) || !mayAffectProtectedMath(transaction)) return transaction;
  const mathRanges = collectMarkdownMathRanges(transaction.startState.doc.toString());
  return deletesUneditedMathRangeFromOutside(transaction, mathRanges) || changesBlockMathClosingBoundaryFromOutside(transaction, mathRanges)
    ? []
    : transaction;
});
