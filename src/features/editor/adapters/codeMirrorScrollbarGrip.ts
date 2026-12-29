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
 * text does. A transparent grip over the thumb takes the drag and maps the pointer to the height known by then.
 */
class ScrollbarGrip {
  private readonly dom = document.createElement('div');
  /** Where the thumb is held, as a share of its height, since the thumb shrinks as the document grows. */
  private heldAt: number | null = null;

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
    this.heldAt = (event.clientY - box.top) / box.height;
    this.dom.setPointerCapture(event.pointerId);
  };

  private readonly drag = (event: PointerEvent) => {
    const thumb = this.heldAt === null ? null : readThumb(this.view);
    if (!thumb || thumb.range <= 0) return;
    const scroller = this.view.scrollDOM;
    const thumbTop = event.clientY - scroller.getBoundingClientRect().top - this.heldAt! * thumb.size;
    const share = Math.min(1, Math.max(0, thumbTop / thumb.range));
    scroller.scrollTop = share * (scroller.scrollHeight - scroller.clientHeight);
  };

  private readonly release = () => {
    this.heldAt = null;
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
