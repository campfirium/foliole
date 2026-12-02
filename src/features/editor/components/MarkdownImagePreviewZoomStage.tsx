import { useEffect, useRef, useState, type CSSProperties, type MouseEventHandler, type ReactNode } from 'react';

type View = { x: number; y: number; scale: number };
const fitted: View = { x: 0, y: 0, scale: 1 };
const MIN_SCALE = 0.25;
const MIN_MAX_SCALE = 8;
const WHEEL_LINE_PIXELS = 16;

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

export function MarkdownImagePreviewZoomStage(props: {
  children: (view: { scale: number; style: CSSProperties }) => ReactNode;
  className: string;
  onClick: MouseEventHandler<HTMLDivElement>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState(fitted);
  useEffect(() => {
    const element = stage.current!;
    let current = fitted;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      current = zoomAtPointer(current, event, element);
      setView(current);
    };
    element.addEventListener('wheel', onWheel, { passive: false });
    return () => element.removeEventListener('wheel', onWheel);
  }, []);
  const style = { '--preview-zoom': view.scale, translate: `${view.x}px ${view.y}px` } as CSSProperties;
  return <div ref={stage} className={props.className} onClick={props.onClick}>
    {props.children({ scale: view.scale, style })}
  </div>;
}
