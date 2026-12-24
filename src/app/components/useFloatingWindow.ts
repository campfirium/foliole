import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';

import {
  fitFloatingWindowRect,
  getFullFloatingWindowRect,
  placeFloatingWindow,
  resizeFloatingWindowRect,
  type FloatingWindowEdge,
  type FloatingWindowRect,
  type FloatingWindowSize
} from './floatingWindowGeometry';
import { loadFloatingWindowSize, saveFloatingWindowSize, type FloatingWindowSizeKey } from './floatingWindowSizePreference';

interface PointerDelta { x: number; y: number }

/** While set, embedded pages let the pointer through, so a fast drag is not lost to the page under it. */
const ACTIVE_BODY_CLASS = 'floating-window-active';

function readViewport(): FloatingWindowSize {
  return { height: window.innerHeight, width: window.innerWidth };
}

function useViewport() {
  const [viewport, setViewport] = useState(readViewport);
  useEffect(() => {
    const update = () => setViewport(readViewport());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return viewport;
}

/** Reports how far the pressed pointer has moved until its button is released. Returns a function that stops early. */
function followPointer(event: ReactPointerEvent<HTMLElement>, onMove: (delta: PointerDelta) => void, onEnd: () => void) {
  const { clientX, clientY, currentTarget: target, pointerId } = event;
  const stop = () => {
    target.removeEventListener('pointermove', move);
    target.removeEventListener('pointerup', finish);
    target.removeEventListener('lostpointercapture', finish);
    if (target.hasPointerCapture(pointerId)) target.releasePointerCapture(pointerId);
    document.body.classList.remove(ACTIVE_BODY_CLASS);
  };
  const finish = (endEvent: PointerEvent) => {
    if (endEvent.pointerId !== pointerId) return;
    stop();
    onEnd();
  };
  const move = (moveEvent: PointerEvent) => {
    if (moveEvent.pointerId !== pointerId) return;
    // The button was released where no event reached us.
    if (moveEvent.buttons === 0) finish(moveEvent);
    else onMove({ x: moveEvent.clientX - clientX, y: moveEvent.clientY - clientY });
  };
  target.setPointerCapture(pointerId);
  target.addEventListener('pointermove', move);
  target.addEventListener('pointerup', finish);
  target.addEventListener('lostpointercapture', finish);
  document.body.classList.add(ACTIVE_BODY_CLASS);
  return stop;
}

/** Position and size of one floating window, moved by its header and resized by its edges. */
export function useFloatingWindow(args: {
  /** Where the click that opened the window was. */
  anchorX?: number | undefined;
  /** How many windows of this kind are already open. */
  index?: number;
  sizeKey: FloatingWindowSizeKey;
  /** Top of the area the window belongs to. */
  top?: number | undefined;
}) {
  const viewport = useViewport();
  const [rect, setRect] = useState<FloatingWindowRect>(() => placeFloatingWindow({
    ...args, size: loadFloatingWindowSize(args.sizeKey, viewport), viewport
  }));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stopRef = useRef<(() => void) | undefined>(undefined);
  useEffect(() => () => stopRef.current?.(), []);

  // Fitted when shown, not when stored: a window squeezed by a small app window gets its size back.
  const shown = fitFloatingWindowRect(rect, viewport);

  const track = (event: ReactPointerEvent<HTMLElement>, next: (delta: PointerDelta) => FloatingWindowRect, onDone?: (rect: FloatingWindowRect) => void) => {
    if (event.button !== 0 || !event.isPrimary) return;
    event.preventDefault();
    stopRef.current?.();
    let latest: FloatingWindowRect | null = null;
    stopRef.current = followPointer(event, (delta) => {
      latest = next(delta);
      setRect(latest);
    }, () => {
      if (latest) onDone?.(latest);
    });
  };

  const startMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (isFullscreen || (event.target as HTMLElement).closest('button')) return;
    track(event, (delta) => fitFloatingWindowRect({ ...shown, x: shown.x + delta.x, y: shown.y + delta.y }, viewport));
  };
  const startResize = (edge: FloatingWindowEdge, event: ReactPointerEvent<HTMLElement>) => {
    track(event, (delta) => resizeFloatingWindowRect(shown, edge, delta, viewport), (size) => saveFloatingWindowSize(args.sizeKey, size));
  };

  return {
    isFullscreen,
    rect: isFullscreen ? getFullFloatingWindowRect(viewport) : shown,
    startMove,
    startResize: isFullscreen ? undefined : startResize,
    toggleFullscreen: () => setIsFullscreen((current) => !current)
  };
}
