import { useMemo, type MouseEvent as ReactMouseEvent, type MutableRefObject, type ReactNode } from 'react';

import {
  GestureDirectionHintOverlay,
  GestureTrailOverlay,
  buildGestureTrailPath
} from '../../features/editor/components/markdownEditorGestureTrail';
import { useEditorMouseGesture } from '../../features/editor/components/useEditorMouseGesture';
import { useMouseGestureSettings } from '../../features/settings/context/MouseGestureSettingsProvider';

const SURFACE_CLASS = 'app-scrollbar flex min-h-0 flex-1 overflow-y-auto pt-4 pb-4';
const PLAIN_MARGINS = 'px-4 max-[1080px]:px-2';
/** Balanced breathing room around viewed lists and edit outlines (no left checkbox gutter needed). */
const WIDE_MARGINS = 'px-6 max-[1080px]:px-3';

interface ScrollSurfaceProps {
  children: ReactNode;
  disableUserSelect?: boolean;
  hasWideMargins?: boolean;
  onClick?: ((event: ReactMouseEvent<HTMLDivElement>) => void) | undefined;
  onContextMenu?: ((event: ReactMouseEvent<HTMLDivElement>) => void) | undefined;
  onMouseDown?: ((event: ReactMouseEvent<HTMLDivElement>) => void) | undefined;
  surfaceRef: MutableRefObject<HTMLDivElement | null>;
}

export function FolderListMouseGestureSurface({
  children,
  disableUserSelect = false,
  hasWideMargins = false,
  onClick,
  onContextMenu,
  onMouseDown,
  surfaceRef
}: ScrollSurfaceProps) {
  const { bindings, settings } = useMouseGestureSettings();
  const gesture = useEditorMouseGesture(surfaceRef, bindings, settings);
  const trailPath = useMemo(
    () => buildGestureTrailPath(gesture.trail?.points ?? []),
    [gesture.trail?.points]
  );

  return (
    <div
      className={`relative ${SURFACE_CLASS} ${hasWideMargins ? WIDE_MARGINS : PLAIN_MARGINS} ${disableUserSelect ? 'select-none' : ''}`}
      data-folder-list-gesture-surface="true"
      data-mouse-gesture-surface="true"
      onClick={onClick}
      onContextMenu={(event) => gesture.handleContextMenu(event, onContextMenu)}
      onMouseDown={onMouseDown}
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

/** The part of a list that scrolls, with mouse gestures arbitrated cleanly against right-click context menus. */
export function FolderListScrollSurface({
  children,
  disableUserSelect = false,
  hasWideMargins = false,
  mouseGesturesEnabled,
  onClick,
  onContextMenu,
  onMouseDown,
  surfaceRef
}: ScrollSurfaceProps & { mouseGesturesEnabled: boolean | undefined }) {
  return mouseGesturesEnabled ? (
    <FolderListMouseGestureSurface
      disableUserSelect={disableUserSelect}
      hasWideMargins={hasWideMargins}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseDown={onMouseDown}
      surfaceRef={surfaceRef}
    >
      {children}
    </FolderListMouseGestureSurface>
  ) : (
    <div
      className={`${SURFACE_CLASS} ${hasWideMargins ? WIDE_MARGINS : PLAIN_MARGINS} ${disableUserSelect ? 'select-none' : ''}`}
      onClick={onClick}
      onContextMenu={onContextMenu}
      onMouseDown={onMouseDown}
      ref={surfaceRef}
    >
      {children}
    </div>
  );
}
