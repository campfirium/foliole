import type { MouseEvent as ReactMouseEvent, MutableRefObject } from 'react';

interface GestureContextInteraction {
  gestureIntent: boolean;
  pendingContextMenu: {
    event: ReactMouseEvent<HTMLDivElement>;
    open: (event: ReactMouseEvent<HTMLDivElement>) => void;
  } | null;
}

export function arbitrateEditorGestureContextMenu(
  event: ReactMouseEvent<HTMLDivElement>,
  onContextMenu: ((event: ReactMouseEvent<HTMLDivElement>) => void) | undefined,
  enabled: boolean,
  trackingRef: MutableRefObject<GestureContextInteraction | null>
) {
  const tracking = trackingRef.current;
  if (!enabled || !tracking) {
    onContextMenu?.(event);
    return;
  }
  event.preventDefault();
  if (!tracking.gestureIntent && onContextMenu) {
    tracking.pendingContextMenu = { event, open: onContextMenu };
  }
}

/**
 * Windows sends contextmenu after the release, to whatever is under the pointer by then: another area,
 * or a page the gesture just opened. So it is swallowed at the window, until the next input.
 */
export function suppressContextMenuAfterGesture() {
  const events = ['mousedown', 'keydown', 'blur'];
  const stop = () => {
    window.removeEventListener('contextmenu', swallow, true);
    for (const event of events) window.removeEventListener(event, stop, true);
  };
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
    stop();
  };
  window.addEventListener('contextmenu', swallow, true);
  for (const event of events) window.addEventListener(event, stop, true);
}
