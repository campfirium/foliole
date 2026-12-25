import { useMemo, useRef, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';

import {
  GestureDirectionHintOverlay,
  GestureTrailOverlay,
  buildGestureTrailPath
} from '../../features/editor/components/markdownEditorGestureTrail';
import { useEditorMouseGesture } from '../../features/editor/components/useEditorMouseGesture';
import { useMouseGestureSettings } from '../../features/settings/context/MouseGestureSettingsProvider';

/** Areas that track their own gestures, and layers above the workspace that take none. */
const EXCLUDED_AREAS = '[data-mouse-gesture-surface], [role="dialog"], [role="menu"]';

/** React events also bubble out of portals, so an event may come from outside this element. */
function startsGesture(event: ReactMouseEvent<HTMLDivElement>) {
  const { currentTarget, target } = event;
  return target instanceof Element && currentTarget.contains(target) && !target.closest(EXCLUDED_AREAS);
}

/** Runs mouse gestures anywhere in the workspace and leaves each area's own right-click menu in place. */
export function MouseGestureWindowSurface(props: { children: ReactNode; className: string; style: CSSProperties }) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { bindings, settings } = useMouseGestureSettings();
  const gesture = useEditorMouseGesture(hostRef, bindings, settings);
  const trailPath = useMemo(() => buildGestureTrailPath(gesture.trail?.points ?? []), [gesture.trail?.points]);

  const handleContextMenuCapture = (event: ReactMouseEvent<HTMLDivElement>) => {
    const { nativeEvent } = event;
    const target = event.target as Element;
    let released = false;
    let passed = false;
    gesture.handleContextMenu(event, () => {
      if (released) {
        if (target.isConnected) target.dispatchEvent(new MouseEvent('contextmenu', nativeEvent));
      } else passed = true;
    });
    released = true;
    // Without a tracked press the event goes on to its own menu; otherwise the release decides.
    if (!passed) event.stopPropagation();
  };

  return (
    <div
      className={props.className}
      onContextMenuCapture={handleContextMenuCapture}
      onMouseDownCapture={(event) => {
        if (startsGesture(event)) gesture.handleMouseDownCapture(event);
      }}
      ref={hostRef}
      style={props.style}
    >
      {props.children}
      <GestureTrailOverlay path={trailPath} trail={gesture.trail} />
      <GestureDirectionHintOverlay
        commandTitle={gesture.activeCommandTitle}
        directions={gesture.directions}
        position={gesture.hintPosition}
      />
    </div>
  );
}
