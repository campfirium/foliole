import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';

import { cn } from '../../shared/lib/utils';
import { appFloatingSurfaceClassName } from '../../shared/ui';

import type { FloatingWindowEdge, FloatingWindowRect } from './floatingWindowGeometry';

// The window can cover the title bar, where a press would otherwise move the whole app.
const NO_APP_DRAG = '[-webkit-app-region:no-drag]';

// Mostly outside the window, so they do not cover the page's own scrollbar.
const EDGES: Array<[FloatingWindowEdge, string]> = [
  ['n', 'inset-x-2 -top-1 h-1.5 cursor-ns-resize'],
  ['s', 'inset-x-2 -bottom-1 h-1.5 cursor-ns-resize'],
  ['w', 'inset-y-2 -left-1 w-1.5 cursor-ew-resize'],
  ['e', 'inset-y-2 -right-1 w-1.5 cursor-ew-resize'],
  ['nw', '-left-1 -top-1 size-3 cursor-nwse-resize'],
  ['se', '-bottom-1 -right-1 size-3 cursor-nwse-resize'],
  ['ne', '-right-1 -top-1 size-3 cursor-nesw-resize'],
  ['sw', '-bottom-1 -left-1 size-3 cursor-nesw-resize']
];

export function FloatingWindow(props: {
  children: ReactNode;
  label?: string;
  /** Undefined while the window has a fixed size. */
  onResizeStart: ((edge: FloatingWindowEdge, event: ReactPointerEvent<HTMLElement>) => void) | undefined;
  rect: FloatingWindowRect;
  role?: 'dialog';
}) {
  const { onResizeStart, rect } = props;
  return (
    <div
      className={cn('pointer-events-auto absolute', NO_APP_DRAG)}
      style={{ height: rect.height, left: rect.x, top: rect.y, width: rect.width }}
    >
      <section
        aria-label={props.label}
        className={appFloatingSurfaceClassName('panel', 'flex size-full flex-col overflow-hidden')}
        role={props.role}
      >
        {props.children}
      </section>
      {onResizeStart ? EDGES.map(([edge, className]) => (
        <div
          aria-hidden="true"
          className={cn('absolute touch-none', NO_APP_DRAG, className)}
          data-resize-edge={edge}
          key={edge}
          onPointerDown={(event) => onResizeStart(edge, event)}
        />
      )) : null}
    </div>
  );
}
