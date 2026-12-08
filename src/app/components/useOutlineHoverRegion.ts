import { useEffect, useRef, type RefObject } from 'react';

export const OUTLINE_CLOSE_GRACE_MS = 220;
// How far past the pane edge an open outline still counts as hovered (the pane splitter or window edge).
const OUTLINE_OPEN_OVERSHOOT_PX = 24;

function isPointInside(clientX: number, clientY: number, bounds: { bottom: number; left: number; right: number; top: number }) {
  return clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY <= bounds.bottom;
}

function isPointerInsideOutline(event: MouseEvent, layer: HTMLElement, host: HTMLElement, isOpen: boolean) {
  const layerBounds = layer.getBoundingClientRect();
  // Once open, the scrollbar column and a little past the pane edge still count as inside, so overshooting
  // toward the window edge or onto the pane splitter does not collapse the outline.
  // DOMRect fields are prototype getters, so copy them explicitly rather than spreading the rect.
  const bounds = {
    bottom: layerBounds.bottom,
    left: layerBounds.left,
    right: isOpen
      ? Math.max(layerBounds.right, host.getBoundingClientRect().right + OUTLINE_OPEN_OVERSHOOT_PX)
      : layerBounds.right,
    top: layerBounds.top
  };
  return isPointInside(event.clientX, event.clientY, bounds);
}

export function useOutlineHoverRegion(props: {
  isOpen: boolean;
  isPinned: boolean;
  layerRef: RefObject<HTMLDivElement | null>;
  onEnter: (clientY: number) => void;
  onLeave: () => void;
}) {
  const { isOpen, isPinned, layerRef, onEnter, onLeave } = props;
  // The leave timer lives outside the effect so a re-render during the grace period does not drop it.
  const leaveTimerRef = useRef<number | null>(null);
  useEffect(() => () => {
    if (leaveTimerRef.current !== null) window.clearTimeout(leaveTimerRef.current);
  }, []);
  useEffect(() => {
    const layer = layerRef.current;
    const host = layer?.parentElement;
    if (!layer || !host) return;
    let inside = false;
    const cancelLeave = () => {
      if (leaveTimerRef.current === null) return;
      window.clearTimeout(leaveTimerRef.current);
      leaveTimerRef.current = null;
    };
    const leave = () => {
      const wasActive = inside || isOpen;
      inside = false;
      if (isPinned) return cancelLeave();
      if (!wasActive) return;
      if (!isOpen) return onLeave();
      if (leaveTimerRef.current !== null) return;
      leaveTimerRef.current = window.setTimeout(() => {
        leaveTimerRef.current = null;
        onLeave();
      }, OUTLINE_CLOSE_GRACE_MS);
    };
    const move = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      // Closed: only the pane itself can open the outline. Open: the window-level listener also sees the
      // pointer once it overshoots onto the splitter beside the pane.
      if (!isOpen && !host.contains(target)) return;
      if (host.contains(target) && !layer.contains(target) && target?.closest('button, a, input, textarea, select, [role="button"]')) {
        leave();
        return;
      }
      const nextInside = isPointerInsideOutline(event, layer, host, isOpen);
      if (nextInside) {
        cancelLeave();
        if (!inside && !isOpen) onEnter(event.clientY);
      } else {
        leave();
      }
      inside = nextInside;
    };
    window.addEventListener('mousemove', move);
    host.addEventListener('mouseleave', leave);
    if (isPinned || !isOpen) cancelLeave();
    return () => {
      window.removeEventListener('mousemove', move);
      host.removeEventListener('mouseleave', leave);
    };
  }, [isOpen, isPinned, layerRef, onEnter, onLeave]);
}
