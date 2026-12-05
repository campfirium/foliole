import { useCallback, useEffect, useRef, useState } from 'react';

const SLOP = 8;
const CLOSE_DISTANCE = 120;
const FLICK_DISTANCE = 40;
const FLICK_SPEED = 0.5;
const OWN_GESTURE = 'input, textarea, select, canvas, [contenteditable="true"], [role="slider"]';

type Drag = { x: number; y: number; lastY: number; lastTime: number; speed: number; engaged: boolean };

function scrolledAway(target: Element, sheet: Element): boolean {
  for (let node: Element | null = target; node && node !== sheet; node = node.parentElement) {
    if (node.scrollTop > 0) return true;
  }
  return false;
}

/** Claims only a downward pull that no scrolled list or control inside the sheet can use. */
function moveDrag(drag: Drag, event: TouchEvent): 'wait' | 'drag' | 'drop' {
  const touch = event.touches[0];
  if (!touch || event.touches.length > 1 || !event.cancelable) return 'drop';
  const dx = Math.abs(touch.clientX - drag.x);
  const dy = touch.clientY - drag.y;
  if (!drag.engaged && (dy < 0 || dx > Math.max(dy, 0))) return dx > SLOP || -dy > SLOP ? 'drop' : 'wait';
  if (dy > 0 || drag.engaged) event.preventDefault();
  drag.speed = (touch.clientY - drag.lastY) / Math.max(1, event.timeStamp - drag.lastTime);
  drag.lastY = touch.clientY;
  drag.lastTime = event.timeStamp;
  drag.engaged ||= dy > SLOP;
  return drag.engaged ? 'drag' : 'wait';
}

function shouldClose(drag: Drag, sheetHeight: number) {
  const distance = drag.lastY - drag.y;
  const enough = Math.min(CLOSE_DISTANCE, sheetHeight / 4 || CLOSE_DISTANCE);
  return distance > enough || (distance > FLICK_DISTANCE && drag.speed > FLICK_SPEED);
}

function attachDragDismiss(sheet: HTMLElement, dismiss: () => void) {
  let drag: Drag | null = null;
  const settle = () => {
    drag = null;
    sheet.style.transition = 'transform 160ms ease-out';
    sheet.style.transform = '';
  };
  const start = (event: TouchEvent) => {
    const touch = event.touches[0];
    const target = event.target;
    drag = null;
    if (!touch || event.touches.length > 1 || !(target instanceof Element)) return;
    if (target.closest(OWN_GESTURE) || scrolledAway(target, sheet)) return;
    drag = { x: touch.clientX, y: touch.clientY, lastY: touch.clientY, lastTime: event.timeStamp, speed: 0, engaged: false };
  };
  const move = (event: TouchEvent) => {
    if (!drag) return;
    const state = moveDrag(drag, event);
    if (state === 'drop') return settle();
    if (state !== 'drag') return;
    sheet.style.transition = 'none';
    sheet.style.transform = `translate(0, ${Math.max(0, drag.lastY - drag.y)}px)`;
  };
  const end = (event: TouchEvent) => {
    if (!drag?.engaged) { drag = null; return; }
    const close = event.type === 'touchend' && shouldClose(drag, sheet.offsetHeight);
    settle();
    if (close) dismiss();
  };
  sheet.addEventListener('touchstart', start, { passive: true });
  sheet.addEventListener('touchmove', move, { passive: false });
  sheet.addEventListener('touchend', end);
  sheet.addEventListener('touchcancel', end);
  return () => {
    sheet.removeEventListener('touchstart', start);
    sheet.removeEventListener('touchmove', move);
    sheet.removeEventListener('touchend', end);
    sheet.removeEventListener('touchcancel', end);
  };
}

/** Lets a bottom sheet follow a downward pull and close; returns the ref for the sheet element. */
export function useCompanionSheetDragDismiss(dismiss: () => void) {
  const latest = useRef(dismiss);
  latest.current = dismiss;
  const [sheet, setSheet] = useState<HTMLElement | null>(null);
  useEffect(() => sheet ? attachDragDismiss(sheet, () => latest.current()) : undefined, [sheet]);
  return useCallback((element: HTMLElement | null) => setSheet(element), []);
}
