import { EditorState, StateEffect, StateField, type Transaction, type TransactionSpec } from '@codemirror/state';
import { ViewPlugin, type EditorView, type ViewUpdate } from '@codemirror/view';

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

/** Moves the markers behind `text`, which replaces everything between them and the caret. */
function joinText(pending: PendingMarkEnd, text: string): TransactionSpec & { changes: { from: number; insert: string; to: number } } {
  const { at, markers, markersFrom } = pending;
  const trailing = trailingSpace(text);
  const inner = text.slice(0, text.length - trailing.length);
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
  if (!pending || change.to !== pending.at) return null;
  const { at, markers, markersFrom, textFrom } = pending;
  const spacesFrom = markersFrom + markers.length;
  const end = change.from + change.insert.length;
  const unjoined = at !== textFrom;
  if (change.insert.includes('\n')) {
    if (!unjoined || change.from !== at) return null;
    const { from, insert, to } = joinText(pending, startState.sliceDoc(spacesFrom, at)).changes;
    const split = insert + change.insert;
    return { changes: { from, insert: split, to }, selection: { anchor: from + split.length } };
  }
  // Android can look finished in the middle of a composition, so only `joinComposedText` moves its text.
  if (change.from >= textFrom && (unjoined || transaction.isUserEvent('input.type.compose'))) {
    return { changes: change, effects: setPendingMarkEnd.of({ ...pending, at: end }), selection: { anchor: end } };
  }
  // Keyboards also replace the space just typed, as when two spaces become a period.
  if (change.from >= spacesFrom && change.insert.trim()) {
    return joinText(pending, startState.sliceDoc(spacesFrom, change.from) + change.insert);
  }
  if (unjoined || change.insert.trim() || change.from < spacesFrom) return null;
  return end === spacesFrom
    ? { changes: change, selection: { anchor: markersFrom } }
    : { changes: change, effects: setPendingMarkEnd.of({ ...pending, at: end, textFrom: end }), selection: { anchor: end } };
}

/** The editor still reads the committed text and clears the composition during this time. */
const COMPOSITION_SETTLE_MS = 60;

/** Text from an input method joins once the composition is over, so its marked text is never redrawn. */
const joinComposedText = ViewPlugin.fromClass(class {
  private composing = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  private editContext: EventTarget | null = null;

  constructor(private readonly view: EditorView) {}

  update(update: ViewUpdate) {
    this.followEditContext();
    const pending = update.docChanged && !this.composing ? update.state.field(pendingMarkEndField) : null;
    if (pending && pending.at !== pending.textFrom) this.schedule();
  }

  readonly begin = () => {
    this.composing = true;
    clearTimeout(this.timer);
  };

  readonly finish = () => {
    this.composing = false;
    this.schedule();
  };

  private schedule() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.join(), COMPOSITION_SETTLE_MS);
  }

  destroy() {
    clearTimeout(this.timer);
    this.listen('removeEventListener');
  }

  /** Android reports compositions here instead of on the content element, and only while the text is editable. */
  private followEditContext() {
    const { editContext = null } = this.view.contentDOM as HTMLElement & { editContext?: EventTarget | null };
    if (editContext === this.editContext) return;
    this.listen('removeEventListener');
    this.editContext = editContext;
    this.composing = false;
    this.listen('addEventListener');
  }

  private listen(method: 'addEventListener' | 'removeEventListener') {
    this.editContext?.[method]('compositionstart', this.begin);
    this.editContext?.[method]('compositionend', this.finish);
  }

  private join() {
    const { state } = this.view;
    const pending = state.field(pendingMarkEndField);
    if (!pending || pending.at === pending.textFrom || this.composing || this.view.composing) return;
    this.view.dispatch({ ...joinText(pending, state.sliceDoc(pending.markersFrom + pending.markers.length, pending.at)), userEvent: 'input.format' });
  }
}, {
  eventObservers: {
    compositionend() { this.finish(); },
    compositionstart() { this.begin(); }
  }
});

export const pendingMarkEnd = [pendingMarkEndField, joinComposedText];
