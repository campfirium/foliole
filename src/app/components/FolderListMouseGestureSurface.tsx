import { useMemo, type MutableRefObject, type ReactNode } from 'react';

import {
  GestureDirectionHintOverlay,
  GestureTrailOverlay,
  buildGestureTrailPath
} from '../../features/editor/components/markdownEditorGestureTrail';
import { useEditorMouseGesture } from '../../features/editor/components/useEditorMouseGesture';
import { useMouseGestureSettings } from '../../features/settings/context/MouseGestureSettingsProvider';

const SURFACE_CLASS = 'app-scrollbar flex min-h-0 flex-1 overflow-y-auto pt-4 pb-4';
const PLAIN_MARGINS = 'px-4 max-[1080px]:px-2';
/** Leaves room for what sits beside the list: checkboxes and the outline of a view being edited. */
const WIDE_MARGINS = 'pl-10 pr-5';

export function FolderListMouseGestureSurface({
  children,
  hasWideMargins = false,
  surfaceRef
}: {
  children: ReactNode;
  hasWideMargins?: boolean;
  surfaceRef: MutableRefObject<HTMLDivElement | null>;
}) {
  const { bindings, settings } = useMouseGestureSettings();
  const gesture = useEditorMouseGesture(surfaceRef, bindings, settings);
  const trailPath = useMemo(
    () => buildGestureTrailPath(gesture.trail?.points ?? []),
    [gesture.trail?.points]
  );

  return (
    <div
      className={`relative ${SURFACE_CLASS} ${hasWideMargins ? WIDE_MARGINS : PLAIN_MARGINS}`}
      data-folder-list-gesture-surface="true"
      onContextMenu={(event) => gesture.handleContextMenu(event)}
      onMouseDownCapture={gesture.handleMouseDownCapture}
      ref={surfaceRef}
    >
      {children}
      <GestureTrailOverlay path={trailPath} trail={gesture.trail} />
      <GestureDirectionHintOverlay
        commandTitle={gesture.activeCommandTitle}
        directions={gesture.directions}
        position={gesture.hintPosition}
      />
    </div>
  );
}

/** The part of a list that scrolls, with mouse gestures where the list has room for them. */
export function FolderListScrollSurface({ children, hasWideMargins = false, mouseGesturesEnabled, surfaceRef }: {
  children: ReactNode;
  hasWideMargins?: boolean;
  mouseGesturesEnabled: boolean | undefined;
  surfaceRef: MutableRefObject<HTMLDivElement | null>;
}) {
  return mouseGesturesEnabled ? (
    <FolderListMouseGestureSurface hasWideMargins={hasWideMargins} surfaceRef={surfaceRef}>
      {children}
    </FolderListMouseGestureSurface>
  ) : (
    <div ref={surfaceRef} className={`${SURFACE_CLASS} ${hasWideMargins ? WIDE_MARGINS : PLAIN_MARGINS}`}>
      {children}
    </div>
  );
}
