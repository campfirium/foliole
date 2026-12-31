import { useState, type KeyboardEvent, type PointerEvent } from 'react';

import { moveStructureDivider, toggleStructureDividerPane } from './structureViewStore';

const KEYBOARD_STEP = 40;

/** `edge` is where the divider sits now. Dragging it far enough closes the pane on its right, and dragging it back opens that pane again. */
export function StructureDivider({ divider, edge, label, windowWidth }: { divider: 'aide' | 'board'; edge: number; label: string; windowWidth: number }) {
  const [isDragging, setIsDragging] = useState(false);
  const start = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setIsDragging(true);
  };
  const press = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      toggleStructureDividerPane(divider);
      return;
    }
    const direction = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0;
    if (!direction) return;
    event.preventDefault();
    moveStructureDivider(divider, edge + direction * KEYBOARD_STEP);
  };
  return (
    <div
      aria-label={label}
      aria-orientation="vertical"
      aria-valuenow={Math.round(edge)}
      className="structure-divider"
      data-divider={divider}
      data-dragging={isDragging || undefined}
      data-window-edge={edge >= windowWidth || undefined}
      onKeyDown={press}
      onLostPointerCapture={() => setIsDragging(false)}
      onPointerDown={start}
      onPointerMove={event => { if (isDragging) moveStructureDivider(divider, event.clientX); }}
      role="separator"
      style={{ left: Math.min(edge, windowWidth - 1) }}
      tabIndex={0}
    />
  );
}
