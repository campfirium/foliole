import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

const MAX_ZOOM = 4;

type Pinch = { anchorX: number; anchorY: number; distance: number; zoom: number };

function readTouchPair(touches: TouchList, viewport: HTMLElement) {
  const [a, b] = [touches[0]!, touches[1]!];
  const bounds = viewport.getBoundingClientRect();
  return {
    distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
    x: (a.clientX + b.clientX) / 2 - bounds.left,
    y: (a.clientY + b.clientY) / 2 - bounds.top
  };
}

// One finger stays with native scrolling and text selection; only two fingers are taken over here.
function attachPinchZoom(viewport: HTMLElement, content: HTMLElement) {
  let zoom = 1;
  let pinch: Pinch | null = null;
  content.style.zoom = '1';
  const start = (event: TouchEvent) => {
    if (event.touches.length !== 2) return;
    const pair = readTouchPair(event.touches, viewport);
    pinch = { anchorX: (viewport.scrollLeft + pair.x) / zoom, anchorY: (viewport.scrollTop + pair.y) / zoom,
      distance: pair.distance, zoom };
  };
  const move = (event: TouchEvent) => {
    if (!pinch || event.touches.length < 2) return;
    if (event.cancelable) event.preventDefault();
    const pair = readTouchPair(event.touches, viewport);
    // Zooming out stops once the whole table width is on screen.
    const fitWidth = Math.min(1, viewport.clientWidth / (parseFloat(content.style.width) || viewport.clientWidth || 1));
    zoom = Math.min(MAX_ZOOM, Math.max(fitWidth || 1, pinch.zoom * pair.distance / pinch.distance));
    content.style.zoom = String(zoom);
    viewport.scrollLeft = pinch.anchorX * zoom - pair.x;
    viewport.scrollTop = pinch.anchorY * zoom - pair.y;
  };
  const end = (event: TouchEvent) => {
    if (event.touches.length < 2) pinch = null;
  };
  viewport.addEventListener('touchstart', start, { passive: true });
  viewport.addEventListener('touchmove', move, { passive: false });
  viewport.addEventListener('touchend', end);
  viewport.addEventListener('touchcancel', end);
  return () => {
    viewport.removeEventListener('touchstart', start);
    viewport.removeEventListener('touchmove', move);
    viewport.removeEventListener('touchend', end);
    viewport.removeEventListener('touchcancel', end);
  };
}

export function MarkdownTablePreviewZoomViewport({ children, minContentWidth }: { children: ReactNode; minContentWidth: number }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(0);
  useLayoutEffect(() => {
    const element = viewport.current!;
    const measure = () => setAvailable(element.clientWidth);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);
  // A new available width (rotation) starts again from the unzoomed table.
  useEffect(() => attachPinchZoom(viewport.current!, content.current!), [available]);

  return (
    <div className="min-h-0 flex-1 overflow-auto overscroll-contain [touch-action:pan-x_pan-y]" data-markdown-table-zoom-viewport ref={viewport}>
      <div ref={content} style={{ width: `${Math.max(available, minContentWidth)}px` }}>{children}</div>
    </div>
  );
}
