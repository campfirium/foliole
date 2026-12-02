import { useEffect, useRef, useState, type CSSProperties, type MouseEventHandler, type PointerEvent, type ReactNode } from 'react';

type View = { x: number; y: number; scale: number };
const fitted: View = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.25;
const MIN_MAX_SCALE = 8;
const WHEEL_LINE_PIXELS = 16;
const DRAG_THRESHOLD = 4;
const TYPING_TARGET = 'input, textarea, select, [contenteditable="true"], .cm-editor';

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

function usePreviewView(stage: { current: HTMLDivElement | null }) {
  const current = useRef(fitted);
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
  }, [stage]);
  const update = (next: View) => {
    current.current = next;
    setView(next);
  };
  return { current, update, view };
}

// Holding Space switches to the hand temporarily; keys typed into inputs are left alone.
function useSpaceHeld(enabled: boolean) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!enabled) return setHeld(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== 'Space' || event.target instanceof Element && event.target.closest(TYPING_TARGET)) return;
      event.preventDefault();
      setHeld(event.type === 'keydown');
    };
    const release = () => setHeld(false);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', release);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', release);
      setHeld(false);
    };
  }, [enabled]);
  return held;
}

function usePanDrag(args: { active: boolean; current: { current: View }; update: (next: View) => void }) {
  const latest = useRef(args);
  latest.current = args;
  const drag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const justDragged = useRef(false);
  const [dragging, setDragging] = useState(false);
  // Captured ahead of the image's own box selection so the hand wins whenever it is on.
  const onPointerDownCapture = (event: PointerEvent<HTMLDivElement>) => {
    if (!latest.current.active || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('button')) return;
    event.preventDefault();
    event.stopPropagation();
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
      setDragging(true);
    }
    active.x = event.clientX;
    active.y = event.clientY;
    latest.current.update(panBy(latest.current.current.current, dx, dy, event.currentTarget));
  };
  const endDrag = (event: PointerEvent<HTMLDivElement>) => {
    const active = drag.current;
    if (!active || active.id !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
    // The click that follows a drag ends on the stage itself and must not dismiss the preview.
    if (active.moved) {
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
    }
  };
  return { dragging, justDragged,
    handlers: { onPointerCancel: endDrag, onPointerDownCapture, onPointerMove, onPointerUp: endDrag } };
}

export function MarkdownImagePreviewZoomStage(props: {
  children: (view: { panMode: boolean; scale: number; setPanMode: (on: boolean) => void; style: CSSProperties }) => ReactNode;
  className: string;
  // Editable previews own a plain drag for box selection; the hand must be switched on to pan.
  editable: boolean;
  onClick: MouseEventHandler<HTMLDivElement>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [panMode, setPanMode] = useState(false);
  const { current, update, view } = usePreviewView(stage);
  const zoomed = view.scale > 1;
  const spaceHeld = useSpaceHeld(zoomed && props.editable);
  const handActive = zoomed && (!props.editable || panMode || spaceHeld);
  const { dragging, handlers, justDragged } = usePanDrag({ active: handActive, current, update });
  const style = { '--preview-zoom': view.scale, translate: `${view.x}px ${view.y}px` } as CSSProperties;
  return <div ref={stage} className={props.className} style={handActive ? { cursor: dragging ? 'grabbing' : 'grab' } : undefined}
    onClick={event => { if (!justDragged.current) props.onClick(event); }} {...handlers}>
    {props.children({ panMode, scale: view.scale, setPanMode, style })}
  </div>;
}
