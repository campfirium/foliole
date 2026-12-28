import { ViewPlugin, type EditorView } from '@codemirror/view';

type DocumentEdge = 'start' | 'end';

/** The browser starts its scroll shortly after the key; a later one has another cause. */
const NATIVE_SCROLL_START_MS = 300;
/** Text drawn on arrival replaces estimated heights, which can move the end a few times. */
const MAX_SETTLE_FRAMES = 12;

function resolveEdge(event: KeyboardEvent): DocumentEdge | null {
  if (event.defaultPrevented || event.altKey || event.shiftKey) return null;
  if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches('input, textarea, select'))) return null;
  if (event.key === 'Home' || (event.metaKey && event.key === 'ArrowUp')) return 'start';
  if (event.key === 'End' || (event.metaKey && event.key === 'ArrowDown')) return 'end';
  return null;
}

/**
 * Outside editing, the browser itself scrolls to the edge of the document. Its animation is cut short
 * whenever CodeMirror corrects the height of text drawn along the way, so finish the trip directly.
 */
export const documentEdgeKeysReachTheEdge = ViewPlugin.fromClass(class {
  private edge: DocumentEdge | null = null;
  private expiry: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;

  constructor(private readonly view: EditorView) {
    window.addEventListener('keydown', this.onKeydown);
    window.addEventListener('wheel', this.cancel, { capture: true, passive: true });
    window.addEventListener('pointerdown', this.cancel, true);
    view.scrollDOM.addEventListener('scroll', this.onScroll);
  }

  destroy() {
    this.cancel();
    window.removeEventListener('keydown', this.onKeydown);
    window.removeEventListener('wheel', this.cancel, true);
    window.removeEventListener('pointerdown', this.cancel, true);
    this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
  }

  private readonly cancel = () => {
    this.edge = null;
    clearTimeout(this.expiry);
    cancelAnimationFrame(this.frame);
  };

  private readonly onKeydown = (event: KeyboardEvent) => {
    this.cancel();
    this.edge = resolveEdge(event);
    if (this.edge) this.expiry = setTimeout(this.cancel, NATIVE_SCROLL_START_MS);
  };

  /** Waiting for the scroll leaves it to the browser which of the visible panes the key moves. */
  private readonly onScroll = () => {
    const edge = this.edge;
    if (!edge) return;
    this.cancel();
    this.settle(edge, MAX_SETTLE_FRAMES);
  };

  private settle(edge: DocumentEdge, framesLeft: number) {
    const { scrollDOM } = this.view;
    const target = edge === 'start' ? 0 : scrollDOM.scrollHeight - scrollDOM.clientHeight;
    if (Math.abs(scrollDOM.scrollTop - target) > 1) scrollDOM.scrollTop = target;
    if (framesLeft > 0) this.frame = requestAnimationFrame(() => this.settle(edge, framesLeft - 1));
  }
});
