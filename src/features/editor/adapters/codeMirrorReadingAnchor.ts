import { EditorView } from '@codemirror/view';

import { READING_VIEWPORT_RATIO } from './codeMirrorVisiblePosition';

/** Fired from inside the editor by a block that changes height after it was first drawn. */
export const EDITOR_BLOCK_RESIZED_EVENT = 'foliole-editor-block-resized';

const USER_INPUT_EVENTS = ['keydown', 'pointerdown', 'touchstart', 'wheel'] as const;

/** Tells a held reading position that something in the editor changed height. */
export function notifyEditorBlockResized(element: HTMLElement) {
  if (element.isConnected) element.dispatchEvent(new CustomEvent(EDITOR_BLOCK_RESIZED_EVENT, { bubbles: true }));
}

const releases = new WeakMap<EditorView, () => void>();

function scrollToReadingLine(view: EditorView, position: number) {
  // With outer scrolling, CodeMirror's scroller spans the document rather than the viewport.
  const scrollsOutsideEditor = view.dom.closest('[data-scroll-container="outer"]') !== null;
  const yMargin = scrollsOutsideEditor ? 0 : view.scrollDOM.clientHeight * READING_VIEWPORT_RATIO;
  // Lines that were never drawn only have estimated heights, so the first scroll can miss. Measuring right away
  // and scrolling again settles the position before the browser paints, instead of showing the miss for a frame.
  for (let pass = 0; pass < 2; pass += 1) {
    const target = Math.min(position, view.state.doc.length);
    view.dispatch({ effects: EditorView.scrollIntoView(target, { y: 'start', yMargin }) });
    view.coordsAtPos(target);
  }
}

export function releaseReadingAnchor(view: EditorView) {
  releases.get(view)?.();
}

/** Keeps the reading line where it was restored while late blocks change height, until the reader takes over. */
export function holdReadingPosition(view: EditorView, position: number) {
  releaseReadingAnchor(view);
  const text = view.state.doc;
  // Any input counts, not only inside the editor: outer scrolling, toolbars and menus move the view too.
  const page = view.dom.ownerDocument;
  // A block can report its size while CodeMirror is still drawing it, so realign right after, before the paint.
  const hold = () => queueMicrotask(() => {
    if (releases.get(view) !== release) return;
    if (view.state.doc !== text || !view.dom.isConnected) release();
    else scrollToReadingLine(view, position);
  });
  const release = () => {
    releases.delete(view);
    view.dom.removeEventListener(EDITOR_BLOCK_RESIZED_EVENT, hold);
    USER_INPUT_EVENTS.forEach((type) => page.removeEventListener(type, release, true));
  };
  releases.set(view, release);
  view.dom.addEventListener(EDITOR_BLOCK_RESIZED_EVENT, hold);
  USER_INPUT_EVENTS.forEach((type) => page.addEventListener(type, release, { capture: true, passive: true }));
  scrollToReadingLine(view, position);
}
