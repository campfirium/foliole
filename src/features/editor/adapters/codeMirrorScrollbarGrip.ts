import { type EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

const MIN_THUMB_HEIGHT = 24;

interface Thumb { left: number; range: number; size: number; top: number; width: number }

function readThumb({ scrollDOM: scroller }: EditorView): Thumb | null {
  const width = scroller.offsetWidth - scroller.clientWidth;
  const scrollable = scroller.scrollHeight - scroller.clientHeight;
  if (width <= 0 || scrollable <= 0) return null;
  const size = Math.min(scroller.clientHeight, Math.max(MIN_THUMB_HEIGHT, scroller.clientHeight ** 2 / scroller.scrollHeight));
  const range = scroller.clientHeight - size;
  return {
    left: scroller.offsetLeft + (scroller.clientLeft > 0 ? 0 : scroller.clientWidth),
    range, size, top: scroller.offsetTop + range * Math.min(1, scroller.scrollTop / scrollable), width
  };
}

/**
 * Lines that were never drawn only have estimated heights, so the document grows while its scrollbar is dragged.
 * The browser leaves that growth out of a drag in progress, and the pointer reaches the bottom long before the
 * text does. A transparent grip over the thumb takes the drag instead and always reaches both ends.
 */
class ScrollbarGrip {
  private readonly dom = document.createElement('div');
  /** Where the thumb is held, as a share of its height since it shrinks as the document grows, and the last pointer. */
  private held: { share: number; y: number } | null = null;

  constructor(private readonly view: EditorView) {
    this.dom.className = 'cm-scrollbar-grip';
    this.dom.setAttribute('aria-hidden', 'true');
    this.dom.hidden = true;
    this.dom.addEventListener('pointerdown', this.press);
    this.dom.addEventListener('pointermove', this.drag);
    this.dom.addEventListener('lostpointercapture', this.release);
    this.dom.addEventListener('wheel', this.wheel, { passive: true });
    for (const type of ['mousedown', 'click', 'contextmenu']) this.dom.addEventListener(type, this.ignore);
    view.dom.appendChild(this.dom);
    view.scrollDOM.addEventListener('scroll', this.place, { passive: true });
    this.place();
  }

  update(update: ViewUpdate) {
    if (update.geometryChanged) this.place();
  }

  destroy() {
    this.view.scrollDOM.removeEventListener('scroll', this.place);
    this.dom.remove();
  }

  private readonly place = () => {
    this.view.requestMeasure({
      key: this,
      read: readThumb,
      write: (thumb) => {
        this.dom.hidden = !thumb;
        if (!thumb) return;
        Object.assign(this.dom.style, {
          height: `${thumb.size}px`, left: `${thumb.left}px`, top: `${thumb.top}px`, width: `${thumb.width}px`
        });
      }
    });
  };

  private readonly press = (event: PointerEvent) => {
    if (event.button !== 0) return;
    const box = this.dom.getBoundingClientRect();
    this.held = { share: (event.clientY - box.top) / box.height, y: event.clientY };
    this.dom.setPointerCapture(event.pointerId);
  };

  /** Spreads the text that is left over the track that is left, so growth never moves the text by itself. */
  private readonly drag = (event: PointerEvent) => {
    const thumb = this.held && readThumb(this.view);
    if (!this.held || !thumb || thumb.range <= 0) return;
    const scroller = this.view.scrollDOM;
    const first = scroller.getBoundingClientRect().top + this.held.share * thumb.size;
    const last = first + thumb.range;
    const from = Math.min(last, Math.max(first, this.held.y));
    const to = Math.min(last, Math.max(first, event.clientY));
    const end = scroller.scrollHeight - scroller.clientHeight;
    this.held.y = event.clientY;
    if (to === last) scroller.scrollTop = end;
    else if (to === first) scroller.scrollTop = 0;
    else if (to > from) scroller.scrollTop += (end - scroller.scrollTop) * (to - from) / (last - from);
    else if (to < from) scroller.scrollTop -= scroller.scrollTop * (from - to) / (from - first);
  };

  private readonly release = () => {
    this.held = null;
  };

  private readonly wheel = (event: WheelEvent) => {
    if (!event.ctrlKey) this.view.scrollDOM.scrollBy(event.deltaX, event.deltaY);
  };

  /** Like the scrollbar underneath: no focus change, no click and no menu. */
  private readonly ignore = (event: Event) => {
    event.preventDefault();
    if (event.type !== 'mousedown') event.stopPropagation();
  };
}

export const scrollbarGrip = ViewPlugin.fromClass(ScrollbarGrip);
