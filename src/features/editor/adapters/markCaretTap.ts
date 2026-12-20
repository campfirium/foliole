import { ViewPlugin, type EditorView } from '@codemirror/view';

import { hiddenMarkerRunsAt } from './markCaretSpans';

/** Long enough for a double tap to select a word first. */
const TAP_SETTLE_MS = 320;
const TAP_SLOP_PX = 10;

/** The end of a hidden edge opposite to `position`, when both positions are ends of the same edge. */
function oppositeSide(view: EditorView, position: number, current: number) {
  const run = hiddenMarkerRunsAt(view.state, position).find(({ from, to }) =>
    (position === from || position === to) && (current === from || current === to));
  if (!run) return null;
  return position === run.from ? run.to : run.from;
}

/** Touch screens have no arrow keys, so tapping the caret again at a style boundary switches its side. */
export const markCaretTap = ViewPlugin.fromClass(class {
  private tap: { head: number; x: number; y: number } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly view: EditorView) {}

  start(event: TouchEvent) {
    clearTimeout(this.timer);
    const { hasFocus, state } = this.view;
    const touch = event.touches.length === 1 ? event.touches[0]! : null;
    const { main, ranges } = state.selection;
    const ready = hasFocus && !state.readOnly && ranges.length === 1 && main.empty;
    this.tap = touch && ready ? { head: main.head, x: touch.clientX, y: touch.clientY } : null;
  }

  move(event: TouchEvent) {
    const touch = event.touches[0];
    if (!this.tap || !touch) return;
    if (Math.hypot(touch.clientX - this.tap.x, touch.clientY - this.tap.y) > TAP_SLOP_PX) this.tap = null;
  }

  end() {
    const { tap, view } = this;
    this.tap = null;
    if (!tap) return;
    const { doc } = view.state;
    this.timer = setTimeout(() => {
      const { doc: currentDoc, selection: { main } } = view.state;
      if (currentDoc !== doc || !main.empty || !view.hasFocus) return;
      const target = oppositeSide(view, tap.head, main.head);
      if (target !== null && target !== main.head) view.dispatch({ selection: { anchor: target }, userEvent: 'select' });
    }, TAP_SETTLE_MS);
  }

  cancel() {
    this.tap = null;
  }

  destroy() {
    clearTimeout(this.timer);
  }
}, {
  eventObservers: {
    touchcancel() { this.cancel(); },
    touchend() { this.end(); },
    touchmove(event) { this.move(event); },
    touchstart(event) { this.start(event); }
  }
});
