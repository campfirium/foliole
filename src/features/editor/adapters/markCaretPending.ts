import { EditorState, StateEffect, StateField, type Transaction, type TransactionSpec } from '@codemirror/state';
import { ViewPlugin, type EditorView } from '@codemirror/view';

import { type InlineMarkKind, trailingSpace } from '../model/inlineMarkSpans';

/**
 * Markdown styles cannot end in a space, so a space typed at the end of styled text sits outside the
 * markers. Until the caret moves away, typing still continues that text.
 */
export interface PendingMarkEnd {
  /** The caret. */
  at: number;
  kinds: readonly InlineMarkKind[];
  markers: string;
  /** Start of the closing markers; the spaces follow them. */
  markersFrom: number;
  /** End of the spaces; input method text not joined yet runs from here to the caret. */
  textFrom: number;
}

export const setPendingMarkEnd = StateEffect.define<PendingMarkEnd>();

export const pendingMarkEndField = StateField.define<PendingMarkEnd | null>({
  create: () => null,
  update(value, transaction) {
    const next = transaction.effects.find((effect) => effect.is(setPendingMarkEnd));
    if (next) return next.value as PendingMarkEnd;
    return transaction.docChanged || transaction.selection ? null : value;
  }
});

export function pendingMarkEndAt(state: EditorState, position: number) {
  const pending = state.field(pendingMarkEndField, false);
  return pending?.at === position ? pending : null;
}

function joinText(state: EditorState, pending: PendingMarkEnd, text: string): TransactionSpec {
  const { at, markers, markersFrom, textFrom } = pending;
  const trailing = trailingSpace(text);
  const inner = state.sliceDoc(markersFrom + markers.length, textFrom) + text.slice(0, text.length - trailing.length);
  const closedAt = markersFrom + inner.length;
  const end = closedAt + markers.length + trailing.length;
  return {
    changes: { from: markersFrom, insert: inner + markers + trailing, to: at },
    selection: { anchor: trailing ? end : closedAt },
    ...(trailing ? { effects: setPendingMarkEnd.of({ ...pending, at: end, markersFrom: closedAt, textFrom: end }) } : {})
  };
}

/** Resolves an edit made right after a pending end, or null when it is an ordinary edit. */
export function continuePendingMark(
  transaction: Transaction,
  change: { from: number; insert: string; to: number }
): TransactionSpec | null {
  const { startState } = transaction;
  const pending = pendingMarkEndAt(startState, startState.selection.main.head);
  if (!pending || change.insert.includes('\n') || change.to !== pending.at) return null;
  const { at, markers, markersFrom, textFrom } = pending;
  const end = change.from + change.insert.length;
  if (transaction.isUserEvent('input.type.compose') && change.from >= textFrom) {
    return { changes: change, effects: setPendingMarkEnd.of({ ...pending, at: end }), selection: { anchor: end } };
  }
  if (change.from === at && (change.insert.trim() || (change.insert && at !== textFrom))) {
    return joinText(startState, pending, startState.sliceDoc(textFrom, at) + change.insert);
  }
  if (at !== textFrom) return null;
  const spacesFrom = markersFrom + markers.length;
  if (change.insert.trim() || change.from < spacesFrom) return null;
  return end === spacesFrom
    ? { changes: change, selection: { anchor: markersFrom } }
    : { changes: change, effects: setPendingMarkEnd.of({ ...pending, at: end, textFrom: end }), selection: { anchor: end } };
}

/** The editor still reads the committed text and clears the composition during this time. */
const COMPOSITION_SETTLE_MS = 60;

/** Text from an input method joins once the composition is over, so its marked text is never redrawn. */
const joinComposedText = ViewPlugin.fromClass(class {
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly view: EditorView) {}

  schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.join(), COMPOSITION_SETTLE_MS);
  }

  destroy() {
    clearTimeout(this.timer);
  }

  private join() {
    const { composing, state } = this.view;
    const pending = state.field(pendingMarkEndField);
    if (!pending || pending.at === pending.textFrom || composing) return;
    this.view.dispatch({ ...joinText(state, pending, state.sliceDoc(pending.textFrom, pending.at)), userEvent: 'input.format' });
  }
}, {
  eventObservers: {
    compositionend() {
      this.schedule();
    }
  }
});

export const pendingMarkEnd = [pendingMarkEndField, joinComposedText];
