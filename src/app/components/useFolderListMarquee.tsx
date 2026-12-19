import { useRef, useState, type MouseEvent as ReactMouseEvent, type RefObject } from 'react';

import type { FolderListPicking } from './useFolderListPicking';

interface Rect {
  height: number;
  left: number;
  top: number;
  width: number;
}

const DRAG_THRESHOLD_PX = 6;
const IGNORE_SELECTOR = 'button, input, textarea, select, a, [contenteditable="true"], .folder-list-header, [role="columnheader"], [role="menu"], [data-view-edit]';

function rectsIntersect(box: Rect, rect: DOMRect) {
  return !(
    rect.right < box.left ||
    rect.left > box.left + box.width ||
    rect.bottom < box.top ||
    rect.top > box.top + box.height
  );
}

function collectIntersectingIds(root: HTMLDivElement | null, box: Rect, base: ReadonlySet<string>) {
  const next = new Set(base);
  root?.querySelectorAll<HTMLElement>('[data-folder-list-item-id]').forEach((item) => {
    const id = item.dataset.folderListItemId;
    if (id && rectsIntersect(box, item.getBoundingClientRect())) next.add(id);
  });
  return next;
}

/** Left-button marquee box selection across List, Table, and Cards entries. */
export function useFolderListMarquee({ disabled, picking, surfaceRef }: {
  disabled: boolean;
  picking: FolderListPicking;
  surfaceRef: RefObject<HTMLDivElement | null>;
}) {
  const [box, setBox] = useState<Rect | null>(null);
  const justDraggedRef = useRef(false);

  const onMouseDown = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (disabled || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest(IGNORE_SELECTOR)) return;
    const startX = event.clientX;
    const startY = event.clientY;
    const base = event.metaKey || event.ctrlKey || event.shiftKey ? new Set(picking.pickedIds) : new Set<string>();
    let moved = false;
    const onMove = (moveEvent: MouseEvent) => {
      if (!moved && Math.abs(moveEvent.clientX - startX) < DRAG_THRESHOLD_PX && Math.abs(moveEvent.clientY - startY) < DRAG_THRESHOLD_PX) return;
      moved = true;
      const nextBox: Rect = {
        height: Math.abs(moveEvent.clientY - startY), left: Math.min(startX, moveEvent.clientX),
        top: Math.min(startY, moveEvent.clientY), width: Math.abs(moveEvent.clientX - startX)
      };
      setBox(nextBox);
      picking.replace(collectIntersectingIds(surfaceRef.current, nextBox, base));
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      setBox(null);
      if (moved) {
        justDraggedRef.current = true;
        window.setTimeout(() => { justDraggedRef.current = false; }, 40);
      }
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const marqueeOverlay = box ? (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed z-workspace-overlay rounded-sm border border-[rgb(var(--role-accent-rgb)/0.55)] bg-[rgb(var(--role-accent-rgb)/0.12)]"
      data-testid="folder-list-marquee"
      style={box}
    />
  ) : null;
  return { justDraggedRef, marqueeOverlay, onMouseDown };
}
