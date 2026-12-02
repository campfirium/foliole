import { useEffect, useRef, useState, type CSSProperties, type MouseEventHandler, type PointerEvent, type ReactNode } from 'react';

type View = { x: number; y: number; scale: number };
const fitted: View = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.25;
const MIN_MAX_SCALE = 8;
const WHEEL_LINE_PIXELS = 16;
const DRAG_THRESHOLD = 4;
// Pointer-downs here belong to region editing, annotations or buttons, not to panning.
const PAN_BLOCKED = 'button, [data-image-preview-annotation-host], [data-md-image-region-edit], .cm-md-image-region-controls';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

// Zooms around the pointer; an axis that still fits the stage stays centered.
function zoomAtPointer(view: View, event: WheelEvent, stage: HTMLElement): View {
  const image = stage.querySelector<HTMLImageElement>('[data-image-preview-content] img');
  if (!image) return view;
  const bounds = image.getBoundingClientRect();
  const viewport = stage.getBoundingClientRect();
  // A trackpad pinch arrives as a ctrl wheel with much smaller deltas.
  const delta = event.deltaY * (event.deltaMode === 1 ? WHEEL_LINE_PIXELS : 1) * (event.ctrlKey ? 0.01 : 0.002);
  const maxScale = bounds.width ? Math.max(MIN_MAX_SCALE, (image.naturalWidth / bounds.width) * view.scale * 4) : MIN_MAX_SCALE;
  const scale = clamp(view.scale * Math.exp(-delta), MIN_SCALE, maxScale);
  const ratio = scale / view.scale;
  const pointerX = event.clientX - viewport.left - viewport.width / 2;
  const pointerY = event.clientY - viewport.top - viewport.height / 2;
  const limitX = Math.max(0, (bounds.width * ratio - viewport.width) / 2);
  const limitY = Math.max(0, (bounds.height * ratio - viewport.height) / 2);
  return {
    scale,
    x: clamp(pointerX - (pointerX - view.x) * ratio, -limitX, limitX),
    y: clamp(pointerY - (pointerY - view.y) * ratio, -limitY, limitY)
  };
}

// Drags the zoomed image; an axis that still fits the stage stays centered.
function panBy(view: View, dx: number, dy: number, stage: HTMLElement): View {
  const image = stage.querySelector<HTMLImageElement>('[data-image-preview-content] img');
  if (!image) return view;
  const bounds = image.getBoundingClientRect();
  const viewport = stage.getBoundingClientRect();
  const limitX = Math.max(0, (bounds.width - viewport.width) / 2);
  const limitY = Math.max(0, (bounds.height - viewport.height) / 2);
  return { ...view, x: clamp(view.x + dx, -limitX, limitX), y: clamp(view.y + dy, -limitY, limitY) };
}

export function MarkdownImagePreviewZoomStage(props: {
  children: (view: { scale: number; style: CSSProperties }) => ReactNode;
  className: string;
  onClick: MouseEventHandler<HTMLDivElement>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const current = useRef(fitted);
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [view, setView] = useState(fitted);
  useEffect(() => {
    const element = stage.current!;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      current.current = zoomAtPointer(current.current, event, element);
      setView(current.current);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.defaultPrevented || current.current.scale <= 1) return;
    if (event.target instanceof Element && event.target.closest(PAN_BLOCKED)) return;
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    const dx = event.clientX - active.x;
    const dy = event.clientY - active.y;
    if (!active.moved) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      active.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.currentTarget.style.cursor = 'grabbing';
    }
    active.x = event.clientX;
    active.y = event.clientY;
    current.current = panBy(current.current, dx, dy, event.currentTarget);
    setView(current.current);
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    event.currentTarget.style.cursor = current.current.scale > 1 ? 'grab' : '';
    // The click that follows a drag ends on the stage itself and must not dismiss the preview.
    if (active.moved) {
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
    }
  };
  const style = { '--preview-zoom': view.scale, translate: `${view.x}px ${view.y}px` } as CSSProperties;
  return <div ref={stage} className={props.className} style={view.scale > 1 ? { cursor: 'grab' } : undefined}
    onClick={event => { if (!justDragged.current) props.onClick(event); }}
    onPointerCancel={endDrag} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag}>
    {props.children({ scale: view.scale, style })}
  </div>;
}
