import { useEffect, useRef, type RefObject } from 'react';

export const OUTLINE_CLOSE_GRACE_MS = 220;
// How far past the pane edge still counts as hovered: closed, just the pane splitter, so the neighbouring
// sidebar never summons the outline; open, a little more, so overshooting does not collapse it.
const OUTLINE_CLOSED_EDGE_OVERSHOOT_PX = 8;
const OUTLINE_OPEN_EDGE_OVERSHOOT_PX = 24;

function isPointInside(clientX: number, clientY: number, bounds: { bottom: number; left: number; right: number; top: number }) {
  return clientX >= bounds.left && clientX <= bounds.right && clientY >= bounds.top && clientY <= bounds.bottom;
}

function isPointerInsideOutline(event: MouseEvent, layer: HTMLElement, host: HTMLElement, isOpen: boolean) {
  const layerBounds = layer.getBoundingClientRect();
  // The scrollbar column and a little past the pane edge count as inside, so slamming the pointer against
  // the window edge or onto the pane splitter opens the outline, and overshooting does not collapse it.
  // DOMRect fields are prototype getters, so copy them explicitly rather than spreading the rect.
  const bounds = {
    bottom: layerBounds.bottom,
    left: layerBounds.left,
    right: Math.max(layerBounds.right, host.getBoundingClientRect().right +
      (isOpen ? OUTLINE_OPEN_EDGE_OVERSHOOT_PX : OUTLINE_CLOSED_EDGE_OVERSHOOT_PX)),
    top: layerBounds.top
  };
  return isPointInside(event.clientX, event.clientY, bounds);
}

// Controls over the document stay theirs, and Aide beside the text in reading mode keeps its own edge,
// so resizing it never summons the outline.
function isOutlineExcludedTarget(target: Element | null, layer: HTMLElement, host: HTMLElement) {
  if (target?.closest('[data-immersive-aide]')) return true;
  return host.contains(target) && !layer.contains(target)
    && Boolean(target?.closest('button, a, input, textarea, select, [role="button"]'));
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
      // The window-level listener also sees the pointer once it lands on the splitter beside the pane.
      if (isOutlineExcludedTarget(target, layer, host)) {
        leave();
        return;
      }
      const nextInside = isPointerInsideOutline(event, layer, host, isOpen);
      // A held button means a scrollbar drag or text selection, which must not summon the outline.
      if (nextInside && !isOpen && event.buttons !== 0) return;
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
