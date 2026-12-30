import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';

import type { EditorAdapterConnection } from '../../../features/editor/adapters/editorAdapterConnection';
import { useTranslation } from '../../../shared/localization/LocalizationProvider';
import { showAppRuntimeNotice } from '../../../shared/ui/AppRuntimeNotice';
import { useDismissibleSurface } from '../../../shared/ui/useDismissibleSurface';

import { hasStructureDragStarted, readStructureDragSource, StructureBoardDrag } from './structureBoardDrag';
import { moveStructureSection } from './structureViewEdits';
import { useStructureViewStore } from './structureViewStore';

/** Letting go would otherwise also open the card the pointer happens to be over. */
function skipNextClick() {
  const swallow = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); };
  window.addEventListener('click', swallow, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', swallow, true));
}

/** Presses on the board that travel far enough pick a section up; returns the handler and whether one is in the air. */
export function useStructureBoardDrag(board: RefObject<HTMLDivElement | null>, connection: EditorAdapterConnection) {
  const t = useTranslation();
  const [isDragging, setIsDragging] = useState(false);
  const stop = useRef<((drop: boolean) => void) | null>(null);

  const start = useCallback((press: ReactPointerEvent<HTMLElement>) => {
    const source = press.button === 0 && !stop.current ? readStructureDragSource(press.target) : null;
    if (!source || !board.current) return;
    const from = { x: press.clientX, y: press.clientY };
    const { pointerId } = press;
    let drag: StructureBoardDrag | null = null;
    const pickUp = () => {
      const { outline } = useStructureViewStore.getState();
      const element = board.current;
      if (!outline || !element?.parentElement || !source.element.isConnected) return end(false);
      drag = new StructureBoardDrag(element, element.parentElement, source, outline, from);
      setIsDragging(true);
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      const point = { x: event.clientX, y: event.clientY };
      if (!drag && hasStructureDragStarted(from, point)) pickUp();
      if (drag?.matches(useStructureViewStore.getState().outline)) drag.move(point);
      else if (drag) end(false);
    };
    const release = (event: PointerEvent) => { if (event.pointerId === pointerId) end(event.type === 'pointerup'); };
    const cancel = () => end(false);
    const end = (drop: boolean) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', release);
      window.removeEventListener('pointercancel', release);
      window.removeEventListener('blur', cancel);
      stop.current = null;
      if (!drag) return;
      const slot = drag.finish();
      setIsDragging(false);
      skipNextClick();
      if (drop && slot && !moveStructureSection(connection, source.id, slot)) showAppRuntimeNotice(t('desktop.structureView.editFailed'));
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', cancel);
  }, [board, connection, t]);

  useDismissibleSurface({ enabled: isDragging, onDismiss: () => stop.current?.(false) });
  useEffect(() => () => stop.current?.(false), []);
  return { isDragging, start };
}
